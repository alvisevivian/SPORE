const number = new Intl.NumberFormat('en',{maximumFractionDigits:1});
const svg = 'http://www.w3.org/2000/svg';
const chartLayouts = new WeakMap();
let resizeFrame;

window.addEventListener('resize',()=>{
  cancelAnimationFrame(resizeFrame);
  resizeFrame=requestAnimationFrame(()=>{
    for(const chart of document.querySelectorAll('.chart')) {
      if(chart.firstElementChild?.localName==='svg')chartLayouts.get(chart)?.();
    }
  });
});

function layoutChart(container,draw) {
  let previousWidth=0;
  const layout=()=>{
    const width=container.clientWidth;
    if(width<1||width===previousWidth)return;
    previousWidth=width;
    draw(width);
  };
  chartLayouts.set(container,layout);
  layout();
}

function node(tag,attrs={},text) {
  const shape=document.createElementNS(svg,tag);
  Object.entries(attrs).forEach(([key,value])=>shape.setAttribute(key,value));
  if(text!==undefined)shape.textContent=text;
  return shape;
}

export function timeChart(container, datasets, options={}) {
  layoutChart(container,width=>drawTimeChart(container,datasets,options,width));
}

function drawTimeChart(container,datasets,options,w) {
  const {height=184, compact=false, now, ticks=5, interval, cursor, unit=''}=options;
  const h=height,left=compact?38:48,right=w-16,top=11,bottom=h-27;
  const points=datasets.flatMap(item=>item.points).filter(point=>Number.isFinite(point[1]));
  const bands=interval?.flatMap(point=>[point[1],point[2]])??[];
  container.replaceChildren();
  if(!points.length){container.textContent='Select an active sensor to view its chart.';return;}
  const xs=points.map(point=>point[0]), ys=[...points.map(point=>point[1]),...bands];
  const minX=Math.min(...xs), maxX=Math.max(...xs);
  const low=Math.min(...ys), high=Math.max(...ys);
  const pad=Math.max((high-low)*.13,.3);
  const minY=low-pad,maxY=high+pad;
  const px=x=>left+(x-minX)/(maxX-minX||1)*(right-left);
  const py=y=>bottom-(y-minY)/(maxY-minY||1)*(bottom-top);
  const svgNode=node('svg',{viewBox:`0 0 ${w} ${h}`,role:'img','aria-label':options.label??`Time series, ${unit}`});
  if(now!=null) {
    const x=px(now);
    svgNode.append(node('rect',{x,y:top,width:right-x,height:bottom-top,class:'forecast-shade'}));
  }
  for(let i=0;i<ticks;i++){
    const y=top+(bottom-top)/(ticks-1)*i;
    svgNode.append(node('line',{x1:left,y1:y,x2:right,y2:y,class:'chart-grid'}));
    svgNode.append(node('text',{x:left-7,y:y+4,'text-anchor':'end',class:'chart-tick'},number.format(maxY-(maxY-minY)/(ticks-1)*i)));
  }
  if(interval?.length) {
    const upper=interval.map(point=>`${px(point[0])},${py(point[2])}`);
    const lower=[...interval].reverse().map(point=>`${px(point[0])},${py(point[1])}`);
    svgNode.append(node('polygon',{points:[...upper,...lower].join(' '),class:'chart-band'}));
  }
  for(const item of datasets){
    const path=item.points.filter(point=>Number.isFinite(point[1])).map(point=>`${px(point[0])},${py(point[1])}`).join(' ');
    svgNode.append(node('polyline',{points:path,fill:'none',class:item.className??'chart-observed','vector-effect':'non-scaling-stroke'}));
    if(item.dots)for(const [x,y] of item.points) svgNode.append(node('circle',{cx:px(x),cy:py(y),r:3,class:'chart-endpoint'}));
  }
  if(now!=null) svgNode.append(node('line',{x1:px(now),y1:top,x2:px(now),y2:bottom,class:'chart-now'}));
  if(cursor!=null&&cursor>=minX&&cursor<=maxX) svgNode.append(node('line',{x1:px(cursor),y1:top,x2:px(cursor),y2:bottom,class:'chart-cursor'}));
  const labels=options.labels??Array.from({length:compact?4:6},(_,index)=>[minX+(maxX-minX)*index/(compact?3:5),null]);
  const labelGap=compact?32:42;
  const end=px(labels.at(-1)[0]);
  let prior=-Infinity;
  labels.forEach(([x,label],index)=>{
    const position=px(x);
    const isFirst=index===0,isLast=index===labels.length-1;
    if(!isFirst&&!isLast&&(position-prior<labelGap||end-position<labelGap))return;
    const anchor=isFirst?'start':isLast?'end':'middle';
    svgNode.append(node('text',{x:position,y:bottom+17,'text-anchor':anchor,class:'chart-tick'},label??options.formatX?.(x)??number.format(x)));
    prior=position;
  });
  const tooltip=document.createElement('span');
  tooltip.className='chart-tooltip';
  tooltip.hidden=true;
  svgNode.addEventListener('pointermove',event=>{
    const rect=svgNode.getBoundingClientRect();
    const plot=(event.clientX-rect.left)/rect.width*w;
    if(plot<left||plot>right){tooltip.hidden=true;return;}
    const t=minX+(plot-left)/(right-left)*(maxX-minX);
    const match=points.reduce((best,p)=>Math.abs(p[0]-t)<Math.abs(best[0]-t)?p:best,points[0]);
    tooltip.textContent=`${options.formatX?.(match[0])??number.format(match[0])} · ${number.format(match[1])} ${unit}`;
    tooltip.hidden=false;
    const half=tooltip.offsetWidth/2;
    tooltip.style.left=`${Math.max(half,Math.min(rect.width-half,event.clientX-rect.left))}px`;
  });
  svgNode.addEventListener('pointerleave',()=>{tooltip.hidden=true;});
  container.append(svgNode,tooltip);
}

export function scatterChart(container,samples) {
  layoutChart(container,width=>drawScatterChart(container,samples,width));
}

function drawScatterChart(container,samples,w) {
  const h=240,lo=Math.min(...samples.flatMap(point=>[point.actual,point.predicted]))-1;
  const hi=Math.max(...samples.flatMap(point=>[point.actual,point.predicted]))+1;
  const x=value=>45+(value-lo)/(hi-lo)*(w-65);
  const y=value=>h-34-(value-lo)/(hi-lo)*(h-49);
  const graph=node('svg',{viewBox:`0 0 ${w} ${h}`,role:'img','aria-label':'Scatter plot of predicted versus actual PM2.5 at 24 hours, with identity line'});
  for(let i=0;i<6;i++) {
    const tick=lo+(hi-lo)*i/5;
    graph.append(node('line',{x1:45,x2:w-20,y1:y(tick),y2:y(tick),class:'chart-grid'}));
    graph.append(node('text',{x:38,y:y(tick)+3,class:'chart-tick','text-anchor':'end'},number.format(tick)));
    graph.append(node('text',{x:x(tick),y:h-16,class:'chart-tick','text-anchor':'middle'},number.format(tick)));
  }
  graph.append(node('line',{x1:x(lo),y1:y(lo),x2:x(hi),y2:y(hi),class:'chart-now'}));
  for(const point of samples)graph.append(node('circle',{cx:x(point.actual),cy:y(point.predicted),r:3.3,class:'chart-scatter'}));
  container.replaceChildren(graph);
}
