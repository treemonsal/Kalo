/** Content limit and the extra space reserved for ongoing learning, in bytes. */
export const ACCOUNT_LIMIT = 16_000_000;
export const LEARNING_LIMIT = 18_000_000;
/** Same envelope allowance for importing a full export in settings and receiving it on the server. */
export const BACKUP_LIMIT = LEARNING_LIMIT + 500_000;
