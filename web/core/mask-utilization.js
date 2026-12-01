import { CHANNELS } from './mask-channels.js';
export function maskUtilization(result,page) {
  const entries=result.entries.filter(entry=>entry.page===page), area=result.size*result.size;
  const ratio=Object.fromEntries(CHANNELS.map(channel=>[channel,0]));
  for(const {channel,slot} of entries) ratio[channel]+=slot.w*slot.h/area;
  return { items:entries.length,ratio };
}
