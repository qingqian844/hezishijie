// The editor, gallery and shared bread use one 720 × 540 coordinate system.
(function(root){
  'use strict';
  function segment(g,line,from=2){
    const [color,width]=line,x=line[from],y=line[from+1];
    g.fillStyle=g.strokeStyle=color;g.lineWidth=width;g.lineCap=g.lineJoin='round';
    g.beginPath();
    if(line.length===from+2){
      g.arc(x,y,width/2,0,Math.PI*2);g.fill();
    }else{
      g.moveTo(x,y);for(let i=from+2;i<line.length;i+=2)g.lineTo(line[i],line[i+1]);
      g.stroke();
    }
  }
  function render(g,lines){
    g.fillStyle='#fff';g.fillRect(0,0,720,540);
    for(const line of lines)segment(g,line);
  }
  function paper(lines,title){
    const c=document.createElement('canvas');c.width=720;c.height=540;
    c.setAttribute('aria-label',title);
    render(c.getContext('2d'),lines);
    return c;
  }
  root.BoxStrokes={segment,render,paper};
})(window);
