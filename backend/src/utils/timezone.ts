const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getWibDayBounds(now = new Date()): {
  wibDate: string;
  startIso: string;
  endIso: string;
} {
  const wibDate = new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);
  return {
    wibDate,
    startIso: `${wibDate}T00:00:00+07:00`,
    endIso: `${wibDate}T23:59:59.999+07:00`,
  };
}
