/* Paleta pastel compartida por el artwork, la miniatura y los exportadores.
   El formato vertical usa el tramo aguamarina → rosa de la misma paleta. */
window.HumanaBackground={
  stops:[[0,'#fcfdf8'],[.06,'#fcfdf8'],[.16,'#f8f9eb'],[.275,'#c5edef'],[.35,'#9ee4f3'],[.60,'#ecbdc3'],[.78,'#ecbdc3'],[1,'#dec092']],
  axis(portrait){return portrait?{x:.15,y:.30,center:.5}:{x:2/3,y:-1/3,center:.52};},
  draw(ctx,w,h){
    const axis=this.axis(w<=h),a=axis.x/w,b=axis.y/h,norm=a*a+b*b;
    const dx=a/norm,dy=b/norm;
    const gradient=ctx.createLinearGradient(w/2-dx*axis.center,h/2-dy*axis.center,w/2+dx*(1-axis.center),h/2+dy*(1-axis.center));
    for(const [stop,color] of this.stops)gradient.addColorStop(stop,color);
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
  },
  css(w,h,portrait=w<=h){
    const axis=this.axis(portrait),span=Math.abs(axis.x)+Math.abs(axis.y);
    const angle=(Math.atan2(axis.x/w,-axis.y/h)*180/Math.PI+360)%360;
    const stops=this.stops.map(([stop,color])=>color+' '+((.5+(stop-axis.center)/span)*100).toFixed(5)+'%');
    return 'linear-gradient('+angle.toFixed(5)+'deg, '+stops.join(', ')+')';
  }
};
