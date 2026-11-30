import {localClock} from './core.ts';
import {pubmedDateClause} from './pubmed.ts';

// Overlap the last three calendar days because a PubMed record can appear on a
// later date than the publication metadata suggests, and a day-level cursor can
// otherwise advance permanently past a late-arriving record.
export function dailySyncDateClause(settings:Record<string,string>,now=new Date()){
 const today=localClock(now,settings.timezone).date;
 const dates=[settings.last_daily_date,settings.library_initialized_on].filter(date=>date&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&date<=today).sort();
 const overlapStart=new Date(`${today}T00:00:00Z`);
 overlapStart.setUTCDate(overlapStart.getUTCDate()-3);
 const startCandidates=[dates.at(-1)||today,overlapStart.toISOString().slice(0,10)].sort();
 const start=startCandidates[0];
 return pubmedDateClause(start,today,'edat');
}
