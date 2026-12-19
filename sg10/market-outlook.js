// Will a price go up or down next week? It looks at how the product comes from last week and at what
// happened after similar moves in all published series. Following the trend alone is wrong more often
// than right in this data, so the answer is always a frequency, never a certainty.
const DAY = 864e5, MOVE = .03, BIG = .1;
const time = date => Date.parse(date + "T12:00:00Z");
const median = values => { const s = [...values].sort((a,b) => a - b), m = s.length >> 1; return s.length ? s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 : null; };
// The quote closest to `ideal` days away, within the limits.
function near(series, from, ideal, least, most, sign) {
  let best = null;
  for (const item of series) { const days = sign * (item.t - from) / DAY; if (days >= least && days <= most && (!best || Math.abs(days - ideal) < Math.abs(best.days - ideal))) best = { ...item, days }; }
  return best;
}
const bucket = move => Math.abs(move) < MOVE ? 0 : Math.sign(move) * (Math.abs(move) >= BIG ? 2 : 1);

// quotes: [{ key, market, type, date, price, target, spanish }]
export function priceOutlook(quotes, today) {
  const groups = new Map();
  for (const q of quotes) {
    if (!(q.price > 0) || !(time(q.date) <= time(today))) continue;
    if (!groups.has(q.key)) groups.set(q.key,{ ...q, days: new Map() });
    groups.get(q.key).days.set(q.date,q.price);
  }
  const all = [...groups.values()].map(g => ({ ...g, series: [...g.days].map(([date,price]) => ({ date, price, t: time(date) })).sort((a,b) => a.t - b.t) }));
  const similar = new Map([-2,-1,0,1,2].map(id => [id,{ up: 0, same: 0, down: 0, total: 0 }]));
  for (const { type, series } of all) {
    if (!["weekly","publication"].includes(type)) continue;
    for (const item of series) {
      const before = near(series,item.t,7,3,10,-1), after = near(series,item.t,7,3,10,1);
      if (!before || !after) continue;
      const next = after.price / item.price - 1, seen = similar.get(bucket(item.price / before.price - 1));
      seen[next >= MOVE ? "up" : next <= -MOVE ? "down" : "same"]++; seen.total++;
    }
  }
  const fresh = all.filter(g => g.target && time(today) - g.series.at(-1).t <= 14 * DAY);
  const chosen = fresh.some(g => g.spanish) ? fresh.filter(g => g.spanish) : fresh;
  const items = chosen.map(g => {
    const last = g.series.at(-1), week = near(g.series,last.t,7,3,10,-1), month = near(g.series,last.t,28,21,40,-1);
    return { label: g.label, market: g.market, unit: g.unit, price: last.price, date: last.date, week: week && last.price / week.price - 1, month: month && last.price / month.price - 1 };
  }).sort((a,b) => b.date.localeCompare(a.date) || (b.week !== null) - (a.week !== null));
  const weeks = items.filter(item => item.week !== null).map(item => item.week), months = items.filter(item => item.month !== null).map(item => item.month);
  const week = median(weeks), seen = week === null ? null : similar.get(bucket(week));
  let next = null;
  if (seen && seen.total >= 20) {
    const order = ["up","same","down"].map(name => [name,seen[name] / seen.total]).sort((a,b) => b[1] - a[1]);
    next = { likely: order[0][1] - order[1][1] >= .08 ? order[0][0] : null, up: seen.up / seen.total, same: seen.same / seen.total, down: seen.down / seen.total, cases: seen.total };
  }
  return { items, week, month: median(months), rising: weeks.filter(v => v >= MOVE).length, falling: weeks.filter(v => v <= -MOVE).length, measured: weeks.length, next };
}
