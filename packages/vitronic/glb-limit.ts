/** The largest scan model accepted, in bytes; shared with the page, which names it. */
export const MAX_GLB_BYTES = 100 * 1024 * 1024;

/** The same limit in whole megabytes (MiB), as the page says it. */
export const MAX_GLB_MB = MAX_GLB_BYTES / (1024 * 1024);
