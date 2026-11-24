export type TitleStamp = {value: string; at: number; op: string}
export function titleStamp(row: unknown, field: string): TitleStamp | undefined
export function newerTitle(a: TitleStamp, b: TitleStamp): TitleStamp
export function stampObjectiveTitles<T>(previous: T[], next: T[], now: number, newId: () => string, server?: boolean): T[]
