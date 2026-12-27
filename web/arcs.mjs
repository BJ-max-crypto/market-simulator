// Fix undersized groups first, then divide the remaining angle by sample share.
export function arcs(groups) {
  let space=360-3*groups.length, weight=100, start=0;
  const sizes = new Map();
  for (const group of [...groups].sort((a,b)=>a.share-b.share)) {
    const size=Math.max(2, space*group.share/weight);
    sizes.set(group,size);
    weight-=group.share;
    space-=size;
  }
  return groups.map(group=>{
    const size=sizes.get(group);
    const arc={...group,start,size,parts:group.percent.map(p=>size*p/100)};
    start+=size+3;
    return arc;
  });
}
