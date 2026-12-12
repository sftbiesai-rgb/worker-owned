// Browsers keep /data files for a day. Bump this when a release changes what the
// page code expects from them (like renaming a category), so returning visitors
// don't pair the new code with yesterday's files.
const DATA_VERSION = '2026-12-12b'

export const dataUrl = path => `/data/${path}?v=${DATA_VERSION}`
