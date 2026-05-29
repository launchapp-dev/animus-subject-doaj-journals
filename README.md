# animus-subject-doaj-journals

Directory of Open Access Journals journal subject backend plugin for Animus.

This plugin uses the public DOAJ journal search and journal record endpoints to expose open access journal metadata as Animus subjects.

## Usage

```sh
animus plugin install launchapp-dev/animus-subject-doaj-journals
```

Optional environment:

- `DOAJ_JOURNALS_QUERY`: journal search query, default `machine learning`
- `DOAJ_JOURNALS_API_URL`: API base URL, default `https://doaj.org/api`
- `DOAJ_JOURNALS_LOCAL_QUERY`: local post-fetch text filter
- `DOAJ_JOURNALS_LIMIT`: max journals from 1 to 50, default `10`

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```
