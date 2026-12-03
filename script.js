(() => {
  /* ------------------------------------------------------------------------
     1. One Piece Eyecatcher Three.js Wind-Flowing Paper Intro
     ------------------------------------------------------------------------ */
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let onIntroFinished = () => {};

  (() => {
    const intro = document.getElementById("bountyIntro");
    const canvas = document.getElementById("bountyThreeCanvas");
    const counterAnchor = document.getElementById("bountyCounterAnchor");
    const counterMask = document.getElementById("bountyCounterMask");
    const counterVal = document.getElementById("bountyCounterVal");
    const heroSlot = document.getElementById("portraitStage");

    if (!intro || !canvas || !heroSlot || reducedMotion || typeof window.THREE === "undefined") {
      document.body.classList.remove("intro-active");
      document.body.classList.add("is-ready", "ui-reveal", "intro-done");
      if (intro) intro.style.display = "none";
      setTimeout(() => onIntroFinished(), 50);
      return;
    }

    window.scrollTo(0, 0);

    const THREE = window.THREE;
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const scene = new THREE.Scene();
    const FOV = 36;
    const CAM_Z = 10;
    const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.1, 60);
    camera.position.set(0, 0, CAM_Z);

    function getWorldMetrics() {
      const worldH = 2 * CAM_Z * Math.tan((FOV * Math.PI) / 360);
      const pxToWorld = worldH / Math.max(window.innerHeight, 1);
      const rect = heroSlot.getBoundingClientRect();
      const targetW = rect.width * pxToWorld;
      const targetH = rect.height * pxToWorld;
      const targetX = (rect.left + rect.width / 2 - window.innerWidth / 2) * pxToWorld;
      const targetY = -(rect.top + rect.height / 2 - window.innerHeight / 2) * pxToWorld;
      return { worldH, worldW: worldH * camera.aspect, pxToWorld, rect, targetW, targetH, targetX, targetY };
    }

    let metrics = getWorldMetrics();

    // High-subdivision flexible parchment mesh (48 x 64 vertices) so the paper truly bends & ripples!
    const geo = new THREE.PlaneGeometry(metrics.targetW, metrics.targetH, 48, 64);

    // Custom vertex + fragment shader: real travelling wind waves, corner curl, soft shading, double-sided parchment
    const uniforms = {
      uMap: { value: null },
      uTime: { value: 0 },
      uWind: { value: 1.0 },
      uOpacity: { value: 0.0 },
    };

    const vertexShader = `
      uniform float uTime;
      uniform float uWind;
      varying vec2 vUv;
      varying float vShade;

      float waveZ(vec2 p, vec2 uv, float t, float w) {
        // Multi-layered travelling wind billow across the flexible paper
        float billow1 = sin(uv.x * 4.4 - t * 3.1 + uv.y * 1.8) * 0.28;
        float billow2 = sin(uv.y * 5.2 - t * 3.9 - uv.x * 2.2) * 0.20;
        float flutter = sin((uv.x + uv.y) * 9.0 - t * 6.4) * 0.055;
        // Organic paper arch / corner cup bending back into the breeze
        vec2 c = uv - 0.5;
        float cup = -(c.x * c.x * 1.15 + c.y * c.y * 0.72) * 0.75;
        float twist = c.x * c.y * sin(t * 2.2) * 0.85;
        return (billow1 + billow2 + flutter + cup + twist) * w;
      }

      void main() {
        vUv = uv;
        vec3 pos = position;
        float dz = waveZ(pos.xy, uv, uTime, uWind);
        pos.z += dz;

        // Slight foreshortening as paper flexes so it feels physically inextensible
        pos.x *= 1.0 - abs(dz) * 0.045 * uWind;
        pos.y *= 1.0 - abs(dz) * 0.035 * uWind;

        // Compute dynamic fold shading from finite-difference surface slope
        float eps = 0.015;
        float dzx = waveZ(pos.xy, uv + vec2(eps, 0.0), uTime, uWind) - dz;
        float dzy = waveZ(pos.xy, uv + vec2(0.0, eps), uTime, uWind) - dz;
        vec3 n = normalize(vec3(-dzx / eps * 0.12, -dzy / eps * 0.12, 1.0));
        vec3 lightDir = normalize(vec3(-0.35, 0.55, 0.9));
        vShade = clamp(0.80 + dot(n, lightDir) * 0.24, 0.62, 1.08);

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `;

    const fragmentFront = `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vShade;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.05) discard;
        gl_FragColor = vec4(tex.rgb * vShade, tex.a * uOpacity);
      }
    `;

    const fragmentBack = `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vShade;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        // Use only the poster's torn silhouette alpha — completely blank aged parchment on the back!
        float paperAlpha = texture2D(uMap, vUv).a;
        if (paperAlpha < 0.05) discard;

        float grain = noise(vUv * 12.0) * 0.07 + noise(vUv * 36.0) * 0.04;
        float blotch = noise(vUv * 3.8) * 0.09;
        vec2 edge = abs(vUv - 0.5) * 2.0;
        float vig = 1.0 - smoothstep(0.62, 1.04, max(edge.x, edge.y)) * 0.28;
        vec3 backPaper = vec3(0.81, 0.71, 0.55) * (0.90 + grain + blotch) * vig * vShade;
        gl_FragColor = vec4(backPaper, paperAlpha * uOpacity);
      }
    `;

    const matFront = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: fragmentFront,
      transparent: true,
      side: THREE.FrontSide,
    });

    const matBack = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: fragmentBack,
      transparent: true,
      side: THREE.BackSide,
    });

    const paperMesh = new THREE.Group();
    paperMesh.add(new THREE.Mesh(geo, matFront));
    paperMesh.add(new THREE.Mesh(geo, matBack));
    scene.add(paperMesh);

    // Sync centered counter anchor to exact poster size when landed in center
    function syncCounterAnchor() {
      if (!counterAnchor) return;
      counterAnchor.style.width = `${metrics.rect.width}px`;
      counterAnchor.style.height = `${metrics.rect.height}px`;
    }
    syncCounterAnchor();

    let rafId = null;
    let phase = "wind"; // wind -> roll -> hold -> glide -> done
    let startTime = 0;
    let rollStart = 0;
    let holdStart = 0;
    let glideStart = 0;
    let glideFrom = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, wind: 0.04 };
    let uiRevealed = false;

    const WIND_MS = 3100;
    const ROLL_MS = 1700;
    const HOLD_MS = 720;
    const GLIDE_MS = 1250;

    function easeInOutCubic(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function easeOutCubic(t) {
      return 1 - Math.pow(1 - t, 3);
    }

    function cubicBezier(p0, p1, p2, p3, t) {
      const u = 1 - t;
      return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
    }

    function formatBounty(num) {
      return `${Math.round(num).toLocaleString("en-US")}-`;
    }

    function triggerGlide(now) {
      if (phase === "glide" || phase === "done") return;
      phase = "glide";
      glideStart = now;
      metrics = getWorldMetrics();
      glideFrom = {
        x: paperMesh.position.x,
        y: paperMesh.position.y,
        z: paperMesh.position.z,
        rx: paperMesh.rotation.x,
        ry: paperMesh.rotation.y,
        rz: paperMesh.rotation.z,
        wind: uniforms.uWind.value,
      };
      if (counterAnchor) counterAnchor.classList.remove("is-visible");
      if (counterMask) counterMask.classList.add("is-revealed");
      intro.classList.add("is-gliding");
    }

    function cleanup() {
      phase = "done";
      if (rafId) cancelAnimationFrame(rafId);
      document.body.classList.add("is-ready", "ui-reveal", "intro-done");
      document.body.classList.remove("intro-active");
      intro.classList.add("is-done");
      setTimeout(() => {
        intro.style.display = "none";
        geo.dispose();
        matFront.dispose();
        matBack.dispose();
        renderer.dispose();
        onIntroFinished();
      }, 280);
    }

    function animate(now) {
      if (phase === "done") return;
      if (!startTime) startTime = now;
      const elapsedSec = (now - startTime) * 0.001;
      uniforms.uTime.value = elapsedSec;

      if (phase === "wind") {
        const t = Math.min(1, (now - startTime) / WIND_MS);
        const w = metrics.worldW;
        const h = metrics.worldH;

        // Smooth fade in
        uniforms.uOpacity.value = Math.min(1, t / 0.14);

        // Sweeping wind-blown flight arc across the screen before curving gently into dead-center
        const pathT = easeInOutCubic(t);
        const px = cubicBezier(-w * 0.72, -w * 0.12, w * 0.36, 0, pathT) + Math.sin(t * Math.PI * 2.2) * w * 0.05 * (1 - t);
        const py = cubicBezier(h * 0.42, -h * 0.18, h * 0.24, 0, pathT) + Math.cos(t * Math.PI * 2.8) * h * 0.04 * (1 - t);
        const pz = cubicBezier(-4.2, -1.4, 0.8, 0, pathT);

        paperMesh.position.set(px, py, pz);

        // Keep blank parchment back facing viewer for the first ~72% of flight, then flip smoothly face-up as it lands!
        const flipT = t < 0.64 ? 0 : easeInOutCubic((t - 0.64) / 0.36);
        const baseRotY = Math.PI * (1 - flipT);
        const swayY = Math.sin(t * Math.PI * 2.4) * 0.38 * (1 - flipT);
        const rotX = (0.68 * (1 - t) + Math.sin(t * Math.PI * 3.0) * 0.24 * (1 - flipT)) * (1 - flipT * 0.85);
        const rotZ = (-0.52 * (1 - t) + Math.sin(t * Math.PI * 2.0) * 0.34 * (1 - t));

        paperMesh.rotation.set(rotX, baseRotY + swayY, rotZ);

        // Strong wind billow during flight, calming smoothly to a gentle paper settle on landing
        uniforms.uWind.value = 1.05 * (1 - easeOutCubic(t) * 0.94);

        if (t >= 1) {
          phase = "roll";
          rollStart = now;
          paperMesh.position.set(0, 0, 0);
          paperMesh.rotation.set(0, 0, 0);
          uniforms.uWind.value = 0.04;
          syncCounterAnchor();
          if (counterAnchor) counterAnchor.classList.add("is-visible");
        }
      } else if (phase === "roll") {
        const t = Math.min(1, (now - rollStart) / ROLL_MS);
        const eased = easeOutCubic(t);
        const val = t < 1 ? Math.floor((eased * 120000000) / 50000) * 50000 : 120000000;
        if (counterVal) counterVal.textContent = formatBounty(val);

        // Subtle breathing breeze while stationary in center
        uniforms.uWind.value = 0.045;
        paperMesh.rotation.y = Math.sin(elapsedSec * 1.4) * 0.03;
        paperMesh.rotation.z = Math.cos(elapsedSec * 1.1) * 0.01;

        if (t >= 1) {
          phase = "hold";
          holdStart = now;
          if (counterVal) counterVal.textContent = "120,000,000-";
          if (counterMask) counterMask.classList.add("is-revealed");
        }
      } else if (phase === "hold") {
        const t = Math.min(1, (now - holdStart) / HOLD_MS);
        // Subtle pride pulse as 120,000,000- locks in
        const pulse = Math.sin(Math.min(1, t * 2.4) * Math.PI) * 0.035;
        paperMesh.scale.setScalar(1 + pulse);
        uniforms.uWind.value = 0.035;
        paperMesh.rotation.set(0, Math.sin(elapsedSec * 1.3) * 0.02, 0);

        if (t >= 1) {
          paperMesh.scale.setScalar(1);
          triggerGlide(now);
        }
      } else if (phase === "glide") {
        const t = Math.min(1, (now - glideStart) / GLIDE_MS);
        const e = easeInOutCubic(t);

        paperMesh.position.x = glideFrom.x + (metrics.targetX - glideFrom.x) * e;
        paperMesh.position.y = glideFrom.y + (metrics.targetY - glideFrom.y) * e;
        paperMesh.position.z = glideFrom.z * (1 - e);

        // Gentle breeze lift mid-glide, flattening to 0.00 exactly as it lands on the hero slot
        const arc = Math.sin(t * Math.PI);
        paperMesh.rotation.x = glideFrom.rx * (1 - e);
        paperMesh.rotation.y = glideFrom.ry * (1 - e) - arc * 0.14;
        paperMesh.rotation.z = glideFrom.rz * (1 - e) + arc * 0.04;
        uniforms.uWind.value = glideFrom.wind * (1 - e) + arc * 0.24;

        if (!uiRevealed && t >= 0.22) {
          uiRevealed = true;
          document.body.classList.add("is-ready", "ui-reveal");
        }

        if (t >= 1) {
          paperMesh.position.set(metrics.targetX, metrics.targetY, 0);
          paperMesh.rotation.set(0, 0, 0);
          uniforms.uWind.value = 0;
          renderer.render(scene, camera);
          cleanup();
          return;
        }
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    }

    // Load real-photo Wanted poster texture and launch the 3D wind flight
    const loader = new THREE.TextureLoader();
    loader.load(
      "assets/wanted-02-photo.webp?v=5",
      (tex) => {
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        uniforms.uMap.value = tex;
        rafId = requestAnimationFrame(animate);
      },
      undefined,
      () => cleanup()
    );

    window.addEventListener("resize", () => {
      if (phase === "done") return;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      metrics = getWorldMetrics();
      syncCounterAnchor();
    });

    intro.addEventListener("click", () => {
      if (phase !== "glide" && phase !== "done") {
        triggerGlide(performance.now());
      }
    });
  })();

  (() => {
    const PORTRAITS = [
      "assets/wanted-02-photo.webp?v=5",
      "assets/wanted-01-anime.webp?v=5",
      "assets/wanted-03-poly.webp?v=5",
      "assets/wanted-04-sketch.webp?v=5",
      "assets/wanted-05-ink.webp?v=5",
      "assets/wanted-06-thermal.webp?v=5",
    ];

    const stage = document.getElementById("portraitStage");
    const canvas = document.getElementById("portraitCanvas");
    const fallbackImg = document.getElementById("portraitFallback");

    if (!stage || !canvas) return;

    let currentIdx = 0;
    let nextIdx = 0;
    let isBurning = false;
    let activeRunId = 0;
    let burnStart = 0;
    let burnSeed = 3.1;
    let burnAngle = 0.78; // Gentle bottom-left -> top-right corner paper ignition
    let autoTimer = null;

    // Slow, gradual, light real-paper burn
    const BURN_DURATION = 4200;
    const HOLD_DURATION = 4200;

    const gl =
      canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false }) ||
      canvas.getContext("experimental-webgl", { alpha: true, antialias: true, premultipliedAlpha: false });

    if (!gl) {
      function swap(idx) {
        currentIdx = idx;
        if (fallbackImg) fallbackImg.src = PORTRAITS[currentIdx];
      }
      stage.addEventListener("click", () => swap((currentIdx + 1) % PORTRAITS.length));
      if (!reducedMotion) {
        setInterval(() => swap((currentIdx + 1) % PORTRAITS.length), HOLD_DURATION + BURN_DURATION);
      }
      return;
    }

    const vsSource = `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;

    // Light, realistic parchment paper burn: thin toasted paper rim, delicate ember filament, subtle under-sheet shadow
    const fsSource = `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uTexA;
      uniform sampler2D uTexB;
      uniform float uProgress;
      uniform float uSeed;
      uniform float uAngle;
      uniform vec2 uRes;
      uniform vec2 uImgRes;

      float hash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float smoothNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float paperFbm(vec2 p) {
        float v = 0.0;
        float amp = 0.55;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += amp * smoothNoise(p);
          p = rot * p * 2.02 + vec2(1.9, 3.7);
          amp *= 0.48;
        }
        return v;
      }

      // Exact full-poster fit (no cropping off WANTED or MARINE)
      vec2 containUv(vec2 uv) {
        return vec2(uv.x, 1.0 - uv.y);
      }

      void main() {
        vec2 uv = containUv(vUv);
        vec4 colA = texture2D(uTexA, uv);
        vec4 colB = texture2D(uTexB, uv);

        if (uProgress <= 0.001) {
          gl_FragColor = colA;
          return;
        }
        if (uProgress >= 0.999) {
          gl_FragColor = colB;
          return;
        }

        // Organic corner-to-corner paper creep with subtle cellulose irregularity
        vec2 dir = vec2(cos(uAngle), sin(uAngle));
        float sweep = dot(vUv - 0.5, dir) * 0.72 + 0.5;
        float nBroad = paperFbm(vUv * 3.1 + vec2(uSeed * 2.3, uSeed * 1.4));
        float nFiber = smoothNoise(vUv * 18.0 + vec2(uSeed * 4.1, uSeed * 2.9));
        float burnMap = sweep * 0.68 + nBroad * 0.27 + nFiber * 0.05;

        float front = mix(-0.14, 1.14, uProgress);
        float d = burnMap - front;

        // Crisp real paper tear/burn boundary between top sheet (A) and underlying sheet (B)
        float paperMask = smoothstep(-0.006, 0.008, d);

        // Subtle shadow cast by the curling top paper edge onto the underlying poster (B)
        float underShadow = smoothstep(-0.048, -0.002, d) * (1.0 - paperMask);
        vec3 underRgb = colB.rgb * (1.0 - underShadow * 0.28);

        // Light toasted sepia scorch + hairline dark ash rim on the outgoing paper (A)
        float toastZone = smoothstep(0.0, 0.016, d) * (1.0 - smoothstep(0.016, 0.068, d));
        float ashRim = smoothstep(0.0, 0.005, d) * (1.0 - smoothstep(0.005, 0.019, d));
        vec3 topRgb = mix(colA.rgb, colA.rgb * vec3(0.68, 0.48, 0.30), toastZone * 0.68);
        topRgb = mix(topRgb, vec3(0.11, 0.06, 0.03), ashRim * 0.85);

        vec3 baseRgb = mix(underRgb, topRgb, paperMask);
        float baseAlpha = mix(colB.a, colA.a, paperMask);

        // Delicate, light glowing orange-amber ember filament right along the thin paper burn edge
        float thinEmber = exp(-pow((d - 0.003) / 0.0075, 2.0));
        float softWarmth = exp(-pow((d - 0.003) / 0.024, 2.0));
        float emberMod = 0.65 + 0.35 * nFiber;
        float envelope = smoothstep(0.0, 0.08, uProgress) * (1.0 - smoothstep(0.92, 1.0, uProgress));
        float onPaper = smoothstep(0.1, 0.7, max(colA.a, colB.a));

        vec3 glow =
          vec3(0.92, 0.36, 0.08) * softWarmth * 0.24 +
          vec3(1.00, 0.62, 0.18) * thinEmber * 0.68 +
          vec3(1.00, 0.94, 0.78) * pow(thinEmber, 2.6) * 0.45;

        glow *= emberMod * envelope * onPaper;

        gl_FragColor = vec4(baseRgb + glow, baseAlpha);
      }
    `;

    function compile(type, source) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      return sh;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSource));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSource));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uTexA = gl.getUniformLocation(prog, "uTexA");
    const uTexB = gl.getUniformLocation(prog, "uTexB");
    const uProgress = gl.getUniformLocation(prog, "uProgress");
    const uSeed = gl.getUniformLocation(prog, "uSeed");
    const uAngle = gl.getUniformLocation(prog, "uAngle");
    const uRes = gl.getUniformLocation(prog, "uRes");
    const uImgRes = gl.getUniformLocation(prog, "uImgRes");

    const textures = new Array(PORTRAITS.length).fill(null);
    let imgWidth = 492;
    let imgHeight = 656;

    function createTexture(img) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      return tex;
    }

    function resizeCanvas() {
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function drawFrame(progress) {
      const texA = textures[currentIdx];
      const texB = textures[nextIdx];
      if (!texA || !texB) return;

      resizeCanvas();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texA);
      gl.uniform1i(uTexA, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texB);
      gl.uniform1i(uTexB, 1);

      gl.uniform1f(uProgress, progress);
      gl.uniform1f(uSeed, burnSeed);
      gl.uniform1f(uAngle, burnAngle);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform2f(uImgRes, imgWidth, imgHeight);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    function scheduleNext() {
      if (reducedMotion) return;
      clearTimeout(autoTimer);
      autoTimer = setTimeout(() => {
        igniteBurn((currentIdx + 1) % PORTRAITS.length);
      }, HOLD_DURATION);
    }

    function igniteBurn(targetIdx) {
      if (!textures[targetIdx]) return;
      if (isBurning) currentIdx = nextIdx;
      if (targetIdx === currentIdx) return;

      clearTimeout(autoTimer);
      const runId = ++activeRunId;
      nextIdx = targetIdx;
      isBurning = true;
      burnStart = performance.now();
      burnSeed = (burnSeed + 1.43) % 19.0;
      burnAngle = (burnAngle + 0.92) % (Math.PI * 2);

      function step(now) {
        if (runId !== activeRunId) return;
        const raw = Math.min(1, (now - burnStart) / BURN_DURATION);
        // Very smooth sine ease-in-out for gradual melt
        const eased = -(Math.cos(Math.PI * raw) - 1) / 2;
        drawFrame(eased);

        if (raw < 1) {
          requestAnimationFrame(step);
        } else {
          currentIdx = nextIdx;
          isBurning = false;
          drawFrame(0);
          scheduleNext();
        }
      }

      requestAnimationFrame(step);
    }

    let loaded = 0;
    let introDone = false;
    onIntroFinished = () => {
      introDone = true;
      if (textures[currentIdx]) drawFrame(0);
      if (loaded === PORTRAITS.length) scheduleNext();
    };

    PORTRAITS.forEach((src, idx) => {
      const img = new Image();
      img.onload = () => {
        if (idx === 0) {
          imgWidth = img.naturalWidth || 747;
          imgHeight = img.naturalHeight || 1011;
        }
        textures[idx] = createTexture(img);
        loaded += 1;
        if (idx === 0) {
          stage.classList.add("has-webgl");
          drawFrame(0);
        }
        if (loaded === PORTRAITS.length && introDone) {
          scheduleNext();
        }
      };
      img.src = src;
    });

    window.addEventListener("resize", () => {
      if (!isBurning && textures[currentIdx]) drawFrame(0);
    });

    stage.addEventListener("click", () => {
      igniteBurn((isBurning ? nextIdx + 1 : currentIdx + 1) % PORTRAITS.length);
    });

    stage.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        igniteBurn((isBurning ? nextIdx + 1 : currentIdx + 1) % PORTRAITS.length);
      }
    });
  })();

  /* ------------------------------------------------------------------------
     2. Theme Swatches (Obsidian / Ivory / Merlot)
     ------------------------------------------------------------------------ */
  const swatchBtns = Array.from(document.querySelectorAll("[data-theme-set]"));

  function setTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    swatchBtns.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.themeSet === theme));
    });
    try {
      localStorage.setItem("shaffi-editorial-theme", theme);
    } catch {
      // Ignore storage errors
    }
  }

  setTheme(document.documentElement.getAttribute("data-theme") || "obsidian");

  swatchBtns.forEach((btn) => {
    btn.addEventListener("click", () => setTheme(btn.dataset.themeSet || "obsidian"));
  });

  /* ------------------------------------------------------------------------
     3. Header Scroll & Mobile Menu
     ------------------------------------------------------------------------ */
  const topbar = document.getElementById("topbar");
  const menuBtn = document.getElementById("menuBtn");
  const mobileMenu = document.getElementById("mobileMenu");

  function syncTopbar() {
    if (topbar) topbar.classList.toggle("is-scrolled", window.scrollY > 24);
  }
  window.addEventListener("scroll", syncTopbar, { passive: true });
  syncTopbar();

  function setMenu(open) {
    if (!menuBtn || !mobileMenu) return;
    mobileMenu.classList.toggle("is-open", open);
    mobileMenu.setAttribute("aria-hidden", String(!open));
    menuBtn.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("menu-open", open);
  }

  if (menuBtn && mobileMenu) {
    menuBtn.addEventListener("click", () => setMenu(!mobileMenu.classList.contains("is-open")));
    mobileMenu.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => setMenu(false));
    });
  }

  /* ------------------------------------------------------------------------
     4. Floating "View" Cursor Pill on Project Rows
     ------------------------------------------------------------------------ */
  const cursorPill = document.getElementById("cursorPill");
  if (cursorPill && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    let visible = false;
    window.addEventListener(
      "pointermove",
      (e) => {
        if (!visible) return;
        cursorPill.style.transform = `translate3d(${e.clientX - 39}px, ${e.clientY - 39}px, 0) scale(1)`;
      },
      { passive: true }
    );

    document.querySelectorAll("[data-cursor]").forEach((el) => {
      el.addEventListener("pointerenter", (e) => {
        visible = true;
        cursorPill.textContent = el.dataset.cursor || "View";
        cursorPill.style.transform = `translate3d(${e.clientX - 39}px, ${e.clientY - 39}px, 0) scale(1)`;
        cursorPill.classList.add("is-visible");
      });
      el.addEventListener("pointerleave", () => {
        visible = false;
        cursorPill.classList.remove("is-visible");
      });
    });
  }

  /* ------------------------------------------------------------------------
     5. Selected Work — Clean Rows + Full Screenshot Drawer
     ------------------------------------------------------------------------ */
  const PROJECTS = {
    rhubix: {
      img: "assets/proj-rhubix.png",
      alt: "Rhubix Studio website screenshot",
      meta: "01 — RHUBIX STUDIO · CONVERSION WEB STUDIO",
      title: "Rhubix Studio",
      desc: "Dark, high-converting marketing website engineered for Rhubix Studio to turn traffic into subscription web design clients with sharp visual hierarchy and fast performance.",
      stack: ["React", "Conversion UI", "Live Production"],
      links: [
        { label: "Live Site ↗", href: "https://rhubixstudio.com/", primary: true },
        { label: "GitHub ↗", href: "https://github.com/Shaffizy/Rhubic", primary: false },
      ],
    },
    insightblitz: {
      img: "assets/proj-insightblitz.png",
      alt: "InsightBlitz Solutions website screenshot",
      meta: "02 — INSIGHTBLITZ SOLUTIONS · WEB3 GTM & GROWTH",
      title: "InsightBlitz",
      desc: "Executive dark-mode growth agency website built for InsightBlitz to showcase Web3 go-to-market campaigns, KOL partnerships, and 200+ launched projects.",
      stack: ["Web App", "Growth Agency", "Live Production"],
      links: [{ label: "Live Site ↗", href: "https://insightblitz.io/", primary: true }],
    },
    aroda: {
      img: "assets/proj-aroda.png",
      alt: "Aroda commerce infrastructure website screenshot",
      meta: "03 — ARODA · COMMERCE INFRASTRUCTURE",
      title: "Aroda",
      desc: "Clean editorial corporate website for Aroda presenting structured digital business tools and marketplaces built to bring clarity and trust to everyday transactions.",
      stack: ["Responsive Web", "Brand UI", "Netlify"],
      links: [{ label: "Live Site ↗", href: "https://aroda-website.netlify.app/", primary: true }],
    },
    officehack: {
      img: "assets/proj-officehack.png",
      alt: "Office Hack browser PDF toolkit screenshot",
      meta: "04 — OFFICE HACK · 35 BROWSER PDF TOOLS",
      title: "Office Hack",
      desc: "Privacy-first browser PDF toolkit offering 35 local document tools — merge, split, convert, sign, and compress files directly on-device with zero server uploads.",
      stack: ["JavaScript", "Client-Side PDF", "Netlify"],
      links: [{ label: "Live App ↗", href: "https://officehack.netlify.app/", primary: true }],
    },
    church: {
      img: "assets/proj-church-manager.png",
      alt: "Kingdom of Light Ministries Church Manager screenshot",
      meta: "05 — KINGDOM OF LIGHT MINISTRIES · RBAC OPERATIONS",
      title: "Church Manager",
      desc: "Role-based church operations workspace managing scheduling, membership directories, attendance logs, and transparent financial record tracking.",
      stack: ["Full-Stack", "RBAC Auth", "Scheduling & Finance"],
      links: [{ label: "Live App ↗", href: "https://church-manager-te9m.onrender.com/schedule", primary: true }],
    },
    eha: {
      img: "assets/proj-eha-chatbot.png",
      alt: "EHA Legal AI Chatbot screenshot",
      meta: "06 — PARTNERS WEST AFRICA · AI LEGAL ASSISTANT",
      title: "EHA Legal AI Chatbot",
      desc: "A 24/7 multilingual conversational assistant built for Partners West Africa Nigeria to guide citizens through constitutional rights, governance, and legal resources.",
      stack: ["React JS", "AI / LLM Intake", "Responsive UI"],
      links: [{ label: "GitHub ↗", href: "https://github.com/Shaffizy/eha-chatbot.git", primary: true }],
    },
    waje: {
      img: "assets/proj-waje-id.png",
      alt: "Waje Digital ID Card application screenshot",
      meta: "07 — WAJE SMART SOLUTION · LIVE IDENTITY WEB APP",
      title: "Waje Digital ID System",
      desc: "A secure, mobile-first digital identification card platform designed to authenticate staff profiles with instant QR verification and one-tap contact actions.",
      stack: ["React JS", "Digital Identity", "Netlify"],
      links: [
        { label: "Live App ↗", href: "https://waje-id-card.netlify.app/", primary: true },
        { label: "GitHub ↗", href: "https://github.com/Shaffizy/waje_id_card.git", primary: false },
      ],
    },
    sumayyah: {
      img: "assets/proj-sumayyah-clean.png",
      alt: "Sumayyah Hassan Cybersecurity Portfolio screenshot",
      meta: "08 — CLIENT PORTFOLIO · CYBERSECURITY & SOC",
      title: "Sumayyah Hassan Portfolio",
      desc: "Bespoke dark-mode personal portfolio built for a SOC Engineer and penetration tester to present achievements, technical skills, and CV downloads clearly.",
      stack: ["Web App", "Custom UI", "Responsive Design"],
      links: [],
    },
  };

  const workModal = document.getElementById("workModal");
  const workModalBackdrop = document.getElementById("workModalBackdrop");
  const workModalClose = document.getElementById("workModalClose");
  const workModalMeta = document.getElementById("workModalMeta");
  const workModalImg = document.getElementById("workModalImg");
  const workModalTitle = document.getElementById("workModalTitle");
  const workModalDesc = document.getElementById("workModalDesc");
  const workModalStack = document.getElementById("workModalStack");
  const workModalActions = document.getElementById("workModalActions");
  let lastFocus = null;

  function openProject(key) {
    const data = PROJECTS[key];
    if (!data || !workModal) return;
    lastFocus = document.activeElement;

    if (workModalMeta) workModalMeta.textContent = data.meta;
    if (workModalImg) {
      workModalImg.src = data.img;
      workModalImg.alt = data.alt;
    }
    if (workModalTitle) workModalTitle.textContent = data.title;
    if (workModalDesc) workModalDesc.textContent = data.desc;
    if (workModalStack) {
      workModalStack.innerHTML = data.stack.map((s) => `<span>${s}</span>`).join("");
    }
    if (workModalActions) {
      workModalActions.innerHTML = data.links
        .map((l) => {
          const cls = l.primary ? "btn-solid" : "btn-outline";
          return `<a href="${l.href}" target="_blank" rel="noopener" class="${cls}">${l.label}</a>`;
        })
        .join("");
    }

    if (cursorPill) cursorPill.classList.remove("is-visible");
    workModal.hidden = false;
    document.body.classList.add("modal-open");
    if (workModalClose) workModalClose.focus();
  }

  function closeProject() {
    if (!workModal || workModal.hidden) return;
    workModal.hidden = true;
    document.body.classList.remove("modal-open");
    if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
  }

  document.querySelectorAll("[data-work]").forEach((btn) => {
    btn.addEventListener("click", () => openProject(btn.dataset.work));
  });

  if (workModalClose) workModalClose.addEventListener("click", closeProject);
  if (workModalBackdrop) workModalBackdrop.addEventListener("click", closeProject);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeProject();
      setMenu(false);
    }
  });

  /* ------------------------------------------------------------------------
     6. Practice Studio Tabs & Expandable Service Rows
     ------------------------------------------------------------------------ */
  const studioTabs = Array.from(document.querySelectorAll("[data-tab]"));
  const studioPanels = Array.from(document.querySelectorAll(".studio-panel"));

  function activateTab(tabKey) {
    studioTabs.forEach((tab) => {
      const on = tab.dataset.tab === tabKey;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", String(on));
    });

    studioPanels.forEach((panel) => {
      const on = panel.id === `panel-${tabKey}`;
      panel.hidden = !on;
      panel.classList.toggle("is-active", on);
    });
  }

  studioTabs.forEach((tab) => {
    tab.addEventListener("click", () => activateTab(tab.dataset.tab));
  });

  document.querySelectorAll("[data-jump-tab]").forEach((el) => {
    el.addEventListener("click", () => {
      activateTab(el.dataset.jumpTab);
      const practice = document.getElementById("practice");
      if (practice && el.tagName === "BUTTON") {
        practice.scrollIntoView({ behavior: "smooth" });
      }
    });
  });

  // Clean numbered accordion rows for What I Handle
  const serviceRows = Array.from(document.querySelectorAll("[data-service-row]"));
  serviceRows.forEach((row) => {
    const trigger = row.querySelector(".service-trigger");
    if (!trigger) return;
    trigger.addEventListener("click", () => {
      const alreadyOpen = row.classList.contains("is-open");
      serviceRows.forEach((r) => {
        r.classList.remove("is-open");
        const t = r.querySelector(".service-trigger");
        if (t) t.setAttribute("aria-expanded", "false");
      });
      if (!alreadyOpen) {
        row.classList.add("is-open");
        trigger.setAttribute("aria-expanded", "true");
      }
    });
  });

  // Sub-tabs inside Retainers & Proof
  const subPills = Array.from(document.querySelectorAll("[data-sub]"));
  const subViews = Array.from(document.querySelectorAll(".sub-view"));

  subPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      const key = pill.dataset.sub;
      subPills.forEach((p) => {
        const on = p === pill;
        p.classList.toggle("is-active", on);
        p.setAttribute("aria-selected", String(on));
      });
      subViews.forEach((v) => {
        const on = v.id === `sub-${key}`;
        v.hidden = !on;
        v.classList.toggle("is-active", on);
      });
    });
  });

  /* ------------------------------------------------------------------------
     7. Interactive 7-Day Trial Chips + Contact Mode & Form
     ------------------------------------------------------------------------ */
  const checkboxes = Array.from(document.querySelectorAll('#taskGrid input[type="checkbox"]'));
  const plannerTally = document.getElementById("plannerTally");
  const plannerSub = document.getElementById("plannerSub");
  const tasksTextarea = document.getElementById("trialTasks");
  const lockTasksBtn = document.getElementById("lockTasksBtn");

  const contactModeBtns = Array.from(document.querySelectorAll("[data-contact-mode]"));
  const contactPanes = Array.from(document.querySelectorAll(".contact-pane"));

  function setContactMode(mode) {
    contactModeBtns.forEach((b) => {
      const on = b.dataset.contactMode === mode;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", String(on));
    });
    contactPanes.forEach((p) => {
      const on = p.id === `contact-${mode}`;
      p.hidden = !on;
      p.classList.toggle("is-active", on);
    });
  }

  contactModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => setContactMode(btn.dataset.contactMode));
  });

  function syncSelection(force = false) {
    const picked = checkboxes.filter((cb) => cb.checked);
    const hrs = Math.min(10, picked.reduce((sum, cb) => sum + Number(cb.dataset.hours || 0), 0));

    if (plannerTally) {
      plannerTally.textContent =
        picked.length > 0
          ? `${picked.length} selected · ~${hrs} hrs · $0 / 7 days`
          : "0 selected · $0 / 7 days";
    }
    if (plannerSub) {
      plannerSub.textContent =
        picked.length > 0
          ? `Ready to take ~${hrs} hours off your plate this week.`
          : "Select 1–4 tasks to pre-fill your trial brief.";
    }

    if (tasksTextarea && (force || tasksTextarea.dataset.userEdited !== "true")) {
      tasksTextarea.value =
        picked.length > 0
          ? "Tasks for my 7-day free trial:\n" + picked.map((cb) => `- ${cb.value}`).join("\n")
          : "";
    }
  }

  if (tasksTextarea) {
    tasksTextarea.addEventListener("input", () => {
      tasksTextarea.dataset.userEdited = "true";
    });
  }

  checkboxes.forEach((cb) => cb.addEventListener("change", () => syncSelection(false)));

  if (lockTasksBtn) {
    lockTasksBtn.addEventListener("click", () => {
      if (tasksTextarea) tasksTextarea.dataset.userEdited = "false";
      syncSelection(true);
      setContactMode("brief");
    });
  }

  const trialForm = document.getElementById("trialForm");
  const feedbackEl = document.getElementById("formFeedback");
  const sendEmailBtn = document.getElementById("sendEmailBtn");
  const sendWhatsAppBtn = document.getElementById("sendWhatsAppBtn");

  function composeBrief() {
    const name = (document.getElementById("clientName")?.value || "").trim() || "there";
    const email = (document.getElementById("clientEmail")?.value || "").trim();
    const company = (document.getElementById("clientCompany")?.value || "").trim();
    const tz = (document.getElementById("clientTimezone")?.value || "").trim();
    const tasks =
      (document.getElementById("trialTasks")?.value || "").trim() ||
      "(Let's discuss on a quick 10-minute call)";

    return [
      "Hi Shaffi,",
      "",
      "I'd like to claim your 7-Day Free VA Trial.",
      `Name: ${name}`,
      email ? `Email: ${email}` : null,
      company ? `Company / Role: ${company}` : null,
      tz ? `Time Zone: ${tz}` : null,
      "",
      "Tasks for the week:",
      tasks,
    ]
      .filter((line) => line !== null)
      .join("\n");
  }

  if (sendEmailBtn) {
    sendEmailBtn.addEventListener("click", () => {
      const subject = encodeURIComponent("7-Day Free VA Trial Request");
      const body = encodeURIComponent(composeBrief());
      window.location.href = `mailto:Ibrahimikokoshaffi@gmail.com?subject=${subject}&body=${body}`;
    });
  }

  if (sendWhatsAppBtn) {
    sendWhatsAppBtn.addEventListener("click", () => {
      const text = encodeURIComponent(composeBrief());
      window.open(`https://wa.me/2349049055463?text=${text}`, "_blank", "noopener");
    });
  }

  if (trialForm && feedbackEl) {
    trialForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const formData = new FormData(trialForm);

      if (window.location.protocol === "http:" || window.location.protocol === "https:") {
        try {
          const res = await fetch("/", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams(formData).toString(),
          });
          if (res.ok) {
            feedbackEl.textContent = "TRIAL BRIEF RECEIVED — I'LL REPLY WITHIN A FEW HOURS.";
            trialForm.reset();
            checkboxes.forEach((cb) => (cb.checked = false));
            syncSelection(false);
            return;
          }
        } catch {
          // Local preview fallback
        }
      }

      const subject = encodeURIComponent("7-Day Free VA Trial Request");
      const body = encodeURIComponent(composeBrief());
      feedbackEl.textContent = "OPENING YOUR EMAIL CLIENT — OR CLICK WHATSAPP ABOVE.";
      window.location.href = `mailto:Ibrahimikokoshaffi@gmail.com?subject=${subject}&body=${body}`;
    });
  }
})();
