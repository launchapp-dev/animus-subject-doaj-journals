import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const config = {
  apiUrl: "https://doaj.org/api",
  query: "machine learning",
  limit: 10,
};

const journal = {
  id: "0161de6d312246648625e9182d5c64f8",
  created_date: "2022-04-26T09:52:28Z",
  last_updated: "2026-01-15T10:33:48Z",
  admin: {
    ticked: true,
    last_full_review: "2025-01-06",
  },
  bibjson: {
    editorial: {
      review_process: ["Anonymous peer review"],
      review_url: "https://ieeexplore.ieee.org/Xplorehelp/downloads/journal-assets/BDMA/Ethics_Statement_BDMA.pdf",
      board_url: "https://ieeexplore.ieee.org/xpl/aboutJournal.jsp?punumber=8254253",
    },
    keywords: ["data science", "data mining", "big data", "artificial intelligence", "computer science", "machine learning"],
    subject: [{ code: "QA75.5-76.95", scheme: "LCC", term: "Electronic computers. Computer science" }],
    eissn: "2097-406X",
    language: ["EN"],
    title: "Big Data Mining and Analytics",
    pissn: "2096-0654",
    license: [{ NC: false, ND: false, BY: true, type: "CC BY", SA: false, url: "https://creativecommons.org/licenses/by/4.0/" }],
    ref: {
      aims_scope: "https://ieeexplore.ieee.org/xpl/aboutJournal.jsp?punumber=8254253",
      journal: "https://ieeexplore.ieee.org/xpl/RecentIssue.jsp?punumber=8254253",
      oa_statement: "https://ieeexplore.ieee.org/Xplorehelp/downloads/journal-assets/BDMA/OA_Policy_BDMA-20220324.pdf",
    },
    oa_start: 2018,
    apc: { has_apc: false },
    other_charges: { has_other_charges: false },
    publication_time_weeks: 8,
    publisher: { country: "CN", name: "Tsinghua University Press" },
    boai: true,
  },
};

describe("DOAJ journal helpers", () => {
  it("builds ids", () => {
    expect(journalSubjectId("0161de6d312246648625e9182d5c64f8")).toBe("doaj.journal:0161de6d312246648625e9182d5c64f8");
    expect(parseJournalSubjectId("doaj.journal:0161de6d312246648625e9182d5c64f8")).toBe("0161de6d312246648625e9182d5c64f8");
    expect(() => parseJournalSubjectId("doaj.journal:not-valid")).toThrow(/expected id/);
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(config, journal, "2026-05-29T20:00:00Z");
    expect(subject.id).toBe("doaj.journal:0161de6d312246648625e9182d5c64f8");
    expect(subject.kind).toBe("doaj.journal");
    expect(subject.title).toBe("Big Data Mining and Analytics");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("no-apc");
    expect(subject.assignee).toBe("Tsinghua University Press");
    expect(subject.priority).toBe(2);
    expect(subject.url).toBe("https://ieeexplore.ieee.org/xpl/RecentIssue.jsp?punumber=8254253");
    expect(subject.custom?.doaj_id).toBe("0161de6d312246648625e9182d5c64f8");
  });

  it("extracts journal fields", () => {
    expect(journalId(journal)).toBe("0161de6d312246648625e9182d5c64f8");
    expect(titleFromRecord(journal)).toBe("Big Data Mining and Analytics");
    expect(canonicalUrlFromRecord(journal)).toBe("https://ieeexplore.ieee.org/xpl/RecentIssue.jsp?punumber=8254253");
    expect(descriptionFromRecord(journal)).toBe("Tsinghua University Press | CN | Electronic computers. Computer science");
    expect(nativeStatus({ ...journal, admin: { seal: true } })).toBe("doaj-seal");
    expect(statusFromRecord({})).toBe("ready");
    expect(priorityFromRecord({ ...journal, bibjson: { ...journal.bibjson, apc: { has_apc: true } } })).toBe(3);
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(journal)).toEqual(["doaj", "open-access", "journal", "no-apc", "publisher:tsinghua-university-press", "country:cn", "language:en", "license:cc-by", "subject:electronic-computers-computer-science", "no-other-charges", "boai"]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "machine learning" }, journal)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, journal)).toBe(false);
    expect(matchesFilters(config, journal, { labels_all: ["doaj", "no-apc"] })).toBe(true);
  });

  it("normalizes search responses", () => {
    expect(recordsFromSearchResponse({ total: 2, results: [journal, { ...journal, id: "029b1d87b5fa46d8b17d5c6f21b986fc" }] }, 1)).toEqual([journal]);
    expect(recordsFromSearchResponse({ total: 0 }, 10)).toEqual([]);
  });
});
