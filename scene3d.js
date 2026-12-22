/* DUBSPHERE — native WebGL liquid environment. No external runtime or app-state coupling. */
(() => {
  "use strict";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const root = document.createElement("div");
  root.className = "ds-liquid-world";
  root.setAttribute("aria-hidden", "true");
  const canvas = document.createElement("canvas");
  canvas.className = "ds-liquid-world-canvas";
  canvas.setAttribute("aria-hidden", "true");
  root.appendChild(canvas);
  document.body.prepend(root);

  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: "low-power" });
  if (!gl) { root.classList.add("ds-webgl-fallback"); root.dataset.fallback = "unsupported"; return; }

  const vertexSource = [
    "attribute vec2 a_position;",
    "varying vec2 v_uv;",
    "void main(){v_uv=a_position*0.5+0.5;gl_Position=vec4(a_position,0.0,1.0);}"
  ].join("\n");

  const fragmentSource = [
    "precision highp float;",
    "varying vec2 v_uv;",
    "uniform vec2 u_resolution;",
    "uniform float u_time;",
    "uniform vec2 u_pointer;",
    "uniform float u_scroll;",
    "float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",
    "float ribbon(vec3 p,float phase,float width,float frequency){",
    " float wave=sin(p.x*frequency+p.z*1.35+phase)*0.34;",
    " float fold=sin(p.x*2.2-p.z*1.7+phase*0.7)*0.045;",
    " float sheet=abs(p.y-wave-fold)-width;",
    " float bounds=max(abs(p.x)-2.05,abs(p.z)-1.62);",
    " return max(sheet,bounds);",
    "}",
    "float mapScene(vec3 p,out float material){",
    " vec3 a=p;a.xz*=mat2(0.89,-0.46,0.46,0.89);",
    " float da=ribbon(a,u_time*0.22+0.4,0.052,1.22);",
    " vec3 b=p;b.xy*=mat2(0.72,0.69,-0.69,0.72);",
    " float db=ribbon(b,u_time*-0.17+2.1,0.034,1.65);",
    " vec3 c=p;c.xz*=mat2(0.48,0.88,-0.88,0.48);",
    " float dc=ribbon(c,u_time*0.13+4.0,0.022,1.85);",
    " float d=da;material=0.0;if(db<d){d=db;material=1.0;}if(dc<d){d=dc;material=2.0;}return d;",
    "}",
    "vec3 normalAt(vec3 p){float m;vec2 e=vec2(0.0025,0.0);",
    " float x=mapScene(p+vec3(e.x,e.y,e.y),m)-mapScene(p-vec3(e.x,e.y,e.y),m);",
    " float y=mapScene(p+vec3(e.y,e.x,e.y),m)-mapScene(p-vec3(e.y,e.x,e.y),m);",
    " float z=mapScene(p+vec3(e.y,e.y,e.x),m)-mapScene(p-vec3(e.y,e.y,e.x),m);return normalize(vec3(x,y,z));}",
    "vec3 background(vec2 uv){",
    " float glowA=exp(-length((uv-vec2(-0.72,0.18))*vec2(1.1,1.5))*2.2);",
    " float glowB=exp(-length((uv-vec2(0.58,-0.75))*vec2(1.0,1.8))*2.5);",
    " float horizon=exp(-abs(uv.y+0.18)*3.8);",
    " vec3 c=vec3(0.012,0.012,0.018)+vec3(0.11,0.012,0.027)*glowA*0.75;",
    " c+=vec3(0.075,0.009,0.021)*glowB*0.7+vec3(0.018,0.018,0.026)*horizon;",
    " return c+hash21(floor(uv*u_resolution*0.42))*0.012;",
    "}",
    "void main(){",
    " vec2 uv=v_uv*2.0-1.0;uv.x*=u_resolution.x/max(u_resolution.y,1.0);",
    " vec2 pointer=(u_pointer-0.5)*2.0;",
    " vec3 ro=vec3(pointer.x*0.20,pointer.y*0.12+u_scroll*0.08,3.65);",
    " vec3 rd=normalize(vec3(uv.x*0.82,uv.y*0.68,-1.48));",
    " vec3 color=background(uv);float travel=0.0;float material=0.0;bool hit=false;",
    " for(int i=0;i<52;i++){vec3 p=ro+rd*travel;float d=mapScene(p,material);if(d<0.0035){hit=true;break;}travel+=max(d*0.78,0.008);if(travel>6.2)break;}",
    " if(hit){",
    "  vec3 p=ro+rd*travel;vec3 n=normalAt(p);",
    "  vec3 lightA=normalize(vec3(-0.55,0.75,0.8));vec3 lightB=normalize(vec3(0.8,-0.25,0.5));",
    "  vec3 viewDir=normalize(ro-p);float diffuse=max(dot(n,lightA),0.0);",
    "  float rim=pow(1.0-max(dot(n,viewDir),0.0),2.2);",
    "  float specular=pow(max(dot(n,normalize(lightA+viewDir)),0.0),52.0);",
    "  float secondary=pow(max(dot(n,lightB),0.0),4.0);",
    "  vec3 base=material<0.5?vec3(0.24,0.025,0.055):(material<1.5?vec3(0.19,0.20,0.23):vec3(0.32,0.035,0.065));",
    "  color=base*(0.34+diffuse*0.48)+vec3(0.42,0.44,0.50)*specular*1.5;",
    "  color+=vec3(0.92,0.10,0.16)*rim*(0.35+secondary*0.8)+vec3(0.12,0.015,0.03)*secondary;",
    "  color=mix(color,background(uv),smoothstep(2.0,6.1,travel)*0.72);",
    " }",
    " float vignette=1.0-smoothstep(0.18,1.55,length(uv*vec2(0.55,0.72)));",
    " gl_FragColor=vec4(color*(0.68+vignette*0.32),1.0);",
    "}"
  ].join("\n");

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || "Unknown shader error";
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  let program;
  try {
    const vertex = compile(gl.VERTEX_SHADER, vertexSource);
    const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "Unable to link liquid scene");
  } catch (error) {
    root.classList.add("ds-webgl-fallback");
    root.dataset.fallback = "shader";
    console.warn("DUBSPHERE WebGL fallback:", error.message);
    return;
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,3,-1,-1,3]), gl.STATIC_DRAW);
  gl.useProgram(program);
  const position = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniforms = {
    resolution: gl.getUniformLocation(program, "u_resolution"),
    time: gl.getUniformLocation(program, "u_time"),
    pointer: gl.getUniformLocation(program, "u_pointer"),
    scroll: gl.getUniformLocation(program, "u_scroll")
  };

  let width=0,height=0,frame=0,lastFrame=0,elapsed=0,running=false;
  let pointerX=0.5,pointerY=0.5,targetX=0.5,targetY=0.5,scrollValue=0;
  const mobile=window.matchMedia("(max-width: 760px)").matches||!finePointer;
  const frameInterval=mobile?1000/24:1000/36;
  const quality=mobile?0.58:0.76;

  function resize() {
    const ratio=Math.min(1.35,window.devicePixelRatio||1);
    const nextWidth=Math.max(1,Math.floor(window.innerWidth*ratio*quality));
    const nextHeight=Math.max(1,Math.floor(window.innerHeight*ratio*quality));
    if(nextWidth===width&&nextHeight===height)return;
    width=nextWidth;height=nextHeight;canvas.width=width;canvas.height=height;
    gl.viewport(0,0,width,height);gl.useProgram(program);gl.uniform2f(uniforms.resolution,width,height);
  }

  function draw(timestamp) {
    if(!running||document.hidden)return;
    if(!reducedMotion&&timestamp-lastFrame<frameInterval){frame=requestAnimationFrame(draw);return;}
    const delta=lastFrame?Math.min((timestamp-lastFrame)/1000,0.05):0;
    lastFrame=timestamp;if(!reducedMotion)elapsed+=delta;
    pointerX+=(targetX-pointerX)*0.045;pointerY+=(targetY-pointerY)*0.045;
    gl.useProgram(program);gl.uniform1f(uniforms.time,reducedMotion?0:elapsed);
    gl.uniform2f(uniforms.pointer,pointerX,pointerY);gl.uniform1f(uniforms.scroll,scrollValue);
    gl.drawArrays(gl.TRIANGLES,0,3);
    if(!reducedMotion)frame=requestAnimationFrame(draw);
  }

  function start() {
    if(running||document.hidden)return;
    running=true;lastFrame=0;
    if(reducedMotion)draw(0);else frame=requestAnimationFrame(draw);
  }
  function stop() {running=false;if(frame)cancelAnimationFrame(frame);frame=0;}
  function onVisibilityChange(){if(document.hidden)stop();else start();}
  function onPointerMove(event) {
    if(!finePointer)return;
    targetX=Math.max(0,Math.min(1,event.clientX/Math.max(window.innerWidth,1)));
    targetY=Math.max(0,Math.min(1,event.clientY/Math.max(window.innerHeight,1)));
    const surface=event.target.closest?.(".ds-liquid-surface");
    if(surface){const rect=surface.getBoundingClientRect();
      surface.style.setProperty("--ds-glass-x",Math.round((event.clientX-rect.left)/Math.max(rect.width,1)*100)+"%");
      surface.style.setProperty("--ds-glass-y",Math.round((event.clientY-rect.top)/Math.max(rect.height,1)*100)+"%");
    }
  }
  function onScroll(){const max=Math.max(1,document.documentElement.scrollHeight-window.innerHeight);scrollValue=window.scrollY/max;}

  const surfaceSelector=[
    "#site-header .topbar","#site-header .desktop-nav a",".mobile-navigation",
    ".explore-search",".search-panel",".filter",".filter-row",".primary-button",
    ".login-button",".subtle-button",".secondary-button",".danger-button",
    ".icon-button",".mobile-menu-toggle",".save-title-button",".modal",".account-menu",
    ".anime-card",".poster-card",".team-card",".episode-card",".schedule-card",
    ".review-card",".price-card",".membership",".account-panel",".studio-panel",
    ".detail-panel",".season-block",".credits-panel",".review-summary",
    ".locked-membership-card",".watch-tools",".video-frame",".home-welcome",
    ".explore-endcap",".toast","input","textarea","select",".studio-page table",".account-page table"
  ].join(",");

  function markSurfaces(scope) {
    if(scope.nodeType!==1)return;
    if(scope.matches?.(surfaceSelector))scope.classList.add("ds-liquid-surface");
    scope.querySelectorAll?.(surfaceSelector).forEach(element=>element.classList.add("ds-liquid-surface"));
  }
  function observeDynamicSurfaces() {
    markSurfaces(document.body);
    if(!("MutationObserver" in window))return;
    const observer=new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1)markSurfaces(node);
    });
    observer.observe(document.body,{childList:true,subtree:true});
  }

  resize();onScroll();observeDynamicSurfaces();
  window.addEventListener("resize",resize,{passive:true});
  window.addEventListener("scroll",onScroll,{passive:true});
  if(finePointer)document.addEventListener("pointermove",onPointerMove,{passive:true});
  document.addEventListener("visibilitychange",onVisibilityChange);
  start();
})();
