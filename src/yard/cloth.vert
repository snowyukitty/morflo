attribute vec3 p;
attribute vec3 n;
attribute vec2 uv;
uniform vec2 size;
uniform vec3 off;
varying vec3 vn;
varying vec2 vuv;
void main(){vec2 s=p.xy+off.xy+vec2(p.z*.55,p.z*.4)*off.z+vec2(p.x-size.x*.5,p.y-size.y*.5)*p.z*.0005;
gl_Position=vec4(s.x/size.x*2.-1.,1.-s.y/size.y*2.,-p.z*.001,1.);
vn=n;
vuv=uv;}
