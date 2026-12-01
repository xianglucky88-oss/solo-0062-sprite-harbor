export const CHANNELS=['r','g','b'];
export function channelIndex(channel) {
  const index=CHANNELS.indexOf(channel);
  if(index<0) throw new Error(`未知遮罩通道：${channel}`);
  return index;
}
