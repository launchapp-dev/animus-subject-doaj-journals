import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-doaj-journals";
const VERSION = "0.1.0";
const SUBJECT_KIND = "doaj.journal";
const DEFAULT_API_URL = "https://doaj.org/api";
const DEFAULT_QUERY = "machine learning";

interface Config {
  apiUrl: string;
  query: string;
  localQuery?: string;
  limit: number;
}

interface DoajSearchResponse<T> {
  total?: number;
  page?: number;
  pageSize?: number;
  timestamp?: string;
  results?: T[];
}

interface DoajSubjectTerm {
  code?: string;
  scheme?: string;
  term?: string;
}

interface DoajLicense {
  BY?: boolean;
  NC?: boolean;
  ND?: boolean;
  SA?: boolean;
  type?: string;
  url?: string;
}

interface DoajJournal {
  id?: string;
  created_date?: string;
  last_updated?: string;
  admin?: {
    seal?: boolean;
    ticked?: boolean;
    last_full_review?: string;
  };
  bibjson?: {
    alternative_title?: string;
    apc?: {
      has_apc?: boolean;
      url?: string;
    };
    article?: {
      license_display?: string[];
      license_display_example_url?: string;
    };
    boai?: boolean;
    copyright?: {
      author_retains?: boolean;
      url?: string;
    };
    deposit_policy?: {
      has_policy?: boolean;
      is_registered?: boolean;
      service?: string[];
      url?: string;
    };
    discontinued_date?: string;
    editorial?: {
      board_url?: string;
      review_process?: string[];
      review_url?: string;
    };
    eissn?: string;
    keywords?: string[];
    language?: string[];
    license?: DoajLicense[];
    oa_start?: number;
    other_charges?: {
      has_other_charges?: boolean;
      url?: string;
    };
    pissn?: string;
    plagiarism?: {
      detection?: boolean;
      url?: string;
    };
    preservation?: {
      has_preservation?: boolean;
      service?: string[];
      url?: string;
    };
    publication_time_weeks?: number;
    publisher?: {
      country?: string;
      name?: string;
    };
    ref?: {
      aims_scope?: string;
      author_instructions?: string;
      journal?: string;
      license_terms?: string;
      oa_statement?: string;
    };
    subject?: DoajSubjectTerm[];
    title?: string;
    waiver?: {
      has_waiver?: boolean;
      url?: string;
    };
  };
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("DOAJ_JOURNALS_API_URL"), DEFAULT_API_URL),
    query: optionalEnv("DOAJ_JOURNALS_QUERY") ?? DEFAULT_QUERY,
    localQuery: optionalEnv("DOAJ_JOURNALS_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("DOAJ_JOURNALS_LIMIT"), 10, 50),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function journalId(record: DoajJournal): string {
  return record.id ?? "";
}

function journalSubjectId(id: string): string {
  return `${SUBJECT_KIND}:${encodePart(id)}`;
}

function parseJournalSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const value = decodePart(raw).trim();
  if (!/^[a-f0-9]{32}$/i.test(value)) throw new Error(`expected id '${SUBJECT_KIND}:<doaj-journal-id>', got '${id}'`);
  return value;
}

function titleFromRecord(record: DoajJournal): string {
  return record.bibjson?.title || journalId(record);
}

function canonicalUrlFromRecord(record: DoajJournal): string | undefined {
  return record.bibjson?.ref?.journal || record.bibjson?.ref?.aims_scope || record.bibjson?.editorial?.board_url;
}

function nativeStatus(record: DoajJournal): string {
  if (record.admin?.seal) return "doaj-seal";
  if (record.bibjson?.apc?.has_apc === false) return "no-apc";
  if (record.bibjson?.boai) return "boai";
  return "journal";
}

function statusFromRecord(record: DoajJournal): SubjectStatus {
  return journalId(record) && titleFromRecord(record) ? "done" : "ready";
}

function priorityFromRecord(record: DoajJournal): number {
  if (record.admin?.seal) return 1;
  if (record.bibjson?.apc?.has_apc === false && record.bibjson?.boai) return 2;
  if (record.bibjson?.boai) return 3;
  return 4;
}

function labelsFromRecord(record: DoajJournal): string[] {
  const labels = new Set<string>(["doaj", "open-access", "journal", nativeStatus(record)]);
  const bibjson = record.bibjson;
  if (bibjson?.publisher?.name) labels.add(`publisher:${normalizeLabelValue(bibjson.publisher.name)}`);
  if (bibjson?.publisher?.country) labels.add(`country:${bibjson.publisher.country.toLowerCase()}`);
  for (const language of bibjson?.language ?? []) labels.add(`language:${language.toLowerCase()}`);
  for (const license of bibjson?.license ?? []) {
    if (license.type) labels.add(`license:${normalizeLabelValue(license.type)}`);
  }
  for (const subject of bibjson?.subject ?? []) {
    if (subject.term) labels.add(`subject:${normalizeLabelValue(subject.term)}`);
  }
  if (bibjson?.apc?.has_apc === false) labels.add("no-apc");
  if (bibjson?.other_charges?.has_other_charges === false) labels.add("no-other-charges");
  if (bibjson?.boai) labels.add("boai");
  if (record.admin?.seal) labels.add("doaj-seal");
  return [...labels];
}

function descriptionFromRecord(record: DoajJournal): string {
  const bibjson = record.bibjson;
  return [bibjson?.publisher?.name, bibjson?.publisher?.country, bibjson?.subject?.map((subject) => subject.term).filter(Boolean).slice(0, 2).join(", ")].filter(Boolean).join(" | ");
}

function subjectFromRecord(_config: Config, record: DoajJournal, fetchedAt = new Date().toISOString()): Subject {
  const bibjson = record.bibjson;
  return {
    id: journalSubjectId(journalId(record)),
    kind: SUBJECT_KIND,
    title: titleFromRecord(record),
    description: descriptionFromRecord(record),
    status: statusFromRecord(record),
    created_at: record.created_date || fetchedAt,
    updated_at: record.last_updated || record.created_date || fetchedAt,
    labels: labelsFromRecord(record),
    assignee: bibjson?.publisher?.name,
    url: canonicalUrlFromRecord(record),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      doaj_id: record.id,
      alternative_title: bibjson?.alternative_title,
      pissn: bibjson?.pissn,
      eissn: bibjson?.eissn,
      publisher_name: bibjson?.publisher?.name,
      publisher_country: bibjson?.publisher?.country,
      languages: bibjson?.language,
      keywords: bibjson?.keywords,
      subjects: bibjson?.subject?.map((subject) => subject.term).filter(Boolean),
      licenses: bibjson?.license?.map((license) => license.type).filter(Boolean),
      has_apc: bibjson?.apc?.has_apc,
      has_other_charges: bibjson?.other_charges?.has_other_charges,
      boai: bibjson?.boai,
      doaj_seal: record.admin?.seal,
      oa_start: bibjson?.oa_start,
      publication_time_weeks: bibjson?.publication_time_weeks,
      review_process: bibjson?.editorial?.review_process,
      last_full_review: record.admin?.last_full_review,
      raw: record,
    },
  };
}

function recordsFromSearchResponse(response: DoajSearchResponse<DoajJournal>, limit: number): DoajJournal[] {
  return (response.results ?? []).slice(0, limit);
}

function matchesConfiguredFilters(config: Config, record: DoajJournal): boolean {
  if (!config.localQuery) return true;
  const bibjson = record.bibjson;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    journalId(record),
    titleFromRecord(record),
    bibjson?.alternative_title,
    bibjson?.publisher?.name,
    bibjson?.publisher?.country,
    bibjson?.keywords?.join(" "),
    bibjson?.language?.join(" "),
    bibjson?.license?.map((license) => license.type).join(" "),
    bibjson?.subject?.map((subject) => subject.term).join(" "),
    bibjson?.editorial?.review_process?.join(" "),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: DoajJournal, params: SubjectListParams): boolean {
  if (!journalId(record) || !matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class DoajJournalsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, configure?: (url: URL) => void): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    configure?.(url);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`DOAJ API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async search(): Promise<DoajJournal[]> {
    const response = await this.requestJson<DoajSearchResponse<DoajJournal>>(`/search/journals/${encodePart(this.config.query)}`, (url) => {
      url.searchParams.set("page", "1");
      url.searchParams.set("pageSize", String(this.config.limit));
    });
    return recordsFromSearchResponse(response, this.config.limit);
  }

  async get(id: string): Promise<DoajJournal> {
    return this.requestJson<DoajJournal>(`/journals/${encodePart(id)}`);
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: DoajJournalsClient; config: Config } | null = null;
  const runtime = (): { client: DoajJournalsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new DoajJournalsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.search();
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromRecord(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseJournalSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["journal", "boai", "no-apc", "doaj-seal"],
        status_dispatch_hints: [{ native_status: "doaj-seal", status: "done" }],
        custom_fields: ["doaj_id", "alternative_title", "pissn", "eissn", "publisher_name", "publisher_country", "languages", "keywords", "subjects", "licenses", "has_apc", "has_other_charges", "boai", "doaj_seal", "oa_start", "publication_time_weeks", "review_process", "last_full_review", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.search();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  DoajJournalsClient,
  canonicalUrlFromRecord,
  descriptionFromRecord,
  journalId,
  journalSubjectId,
  labelsFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseJournalSubjectId,
  priorityFromRecord,
  recordsFromSearchResponse,
  statusFromRecord,
  subjectFromRecord,
  titleFromRecord,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Directory of Open Access Journals journal subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "DOAJ_JOURNALS_QUERY", description: `Optional DOAJ journal search query. Defaults to ${DEFAULT_QUERY}.`, required: false },
    { name: "DOAJ_JOURNALS_API_URL", description: `Optional DOAJ API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "DOAJ_JOURNALS_LOCAL_QUERY", description: "Optional local text query applied to journals after fetch.", required: false },
    { name: "DOAJ_JOURNALS_LIMIT", description: "Optional maximum journal count from 1 to 50. Defaults to 10.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
