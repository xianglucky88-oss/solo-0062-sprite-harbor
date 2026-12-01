export function frameFor(slot,bleed) {
  return {x:slot.x+bleed,y:slot.y+bleed,w:slot.w-2*bleed,h:slot.h-2*bleed};
}
