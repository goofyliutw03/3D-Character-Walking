export const dressingDyes = ['#a76463', '#547a8b', '#8d804e', '#877393'] as const;
export type DressingDye = typeof dressingDyes[number];
export type DyeChannel = 'cloth' | 'leather' | 'metal';
