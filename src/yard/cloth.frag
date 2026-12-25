precision mediump float;
varying vec3 vn;
varying vec2 vuv;
uniform sampler2D a;
uniform float shadow,night;
uniform vec4 sc;
void main(){if(shadow>.5){gl_FragColor=sc;
return;}
vec3 n=normalize(vn);
if(n.z<0.)n=-n;
vec4 c=texture2D(a,vuv);
float l=dot(n,normalize(vec3(-.55,-.35,.75)));
float s=clamp(1.+(l-.755)*1.9,.42,1.12);
vec2 w=vuv*vec2(520.,390.);
float weave=(sin(w.x*3.1416)*sin(w.y*3.1416))*.012;
// Deep folds stay warm linen, however hard the cloth swings.
vec3 fold=mix(vec3(.72,.66,.63),vec3(1.),clamp((s-.42)/.58,0.,1.));
vec3 k=c.rgb*(fold*max(1.,s)+weave);
k=mix(k,k*vec3(1.,.89,.7),night);
gl_FragColor=vec4(k,c.a);}
