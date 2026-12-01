// Page layout, transparent compositing, and render lifecycle.
import * as THREE from "./vendor/three.module.min.js";
import { capsuleProfile, createCapsuleGeometry, createCapsuleBody } from "./capsule-body.js";
import { shaftSettings, createShaftGeometry, createCapsuleLight } from "./capsule-light.js";

const styles = [
  {
    selector: ".pill--red", side: -1,
    palette: { pigment: 0xd80c25, edge: 0xff463a, shadow: 0x530719, reflection: 0xfff1ec, light: 0xf3213d, escape: 0xff927d },
  },
  {
    selector: ".pill--blue", side: 1,
    palette: { pigment: 0x124bd6, edge: 0x198fff, shadow: 0x102563, reflection: 0xe5f6ff, light: 0x1769ef, escape: 0x76c8ff },
  },
];
const tau = 2 * Math.PI;
const fanPeriodSeconds = 42;
const host = document.querySelector(".pill-pair");
if (host && typeof ResizeObserver !== "undefined" && typeof IntersectionObserver !== "undefined") mount(host);

function mount(host) {
  const stage = host.closest(".viewport-stage");
  const square = host.closest(".viewport-square");
  const anchors = styles.map(({ selector }) => host.querySelector(selector));
  if (!stage || !square || anchors.some(anchor => !anchor)) return;

  const canvas = document.createElement("canvas");
  canvas.className = "capsule-volumetrics";
  canvas.setAttribute("aria-hidden", "true");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, alpha: true, premultipliedAlpha: true, antialias: true,
      depth: false, stencil: false, powerPreference: "low-power",
    });
  } catch {
    return;
  }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 10);
  camera.position.z = 2;
  const bodyGeometry = createCapsuleGeometry();
  const lightGeometry = createShaftGeometry();
  const animation = { phase: { value: 0.5 }, cycle: { value: 0 }, time: { value: 0 } };
  const viewport = {
    stageFromClip: { value: new THREE.Vector4() },
    edgeFade: { value: new THREE.Vector2() },
  };
  const pills = styles.map(({ side, palette }, index) => {
    const group = new THREE.Group();
    const body = createCapsuleBody(bodyGeometry, palette, side, animation);
    const light = createCapsuleLight(lightGeometry, palette, side, animation, viewport);
    group.add(light, body);
    scene.add(group);
    return { anchor: anchors[index], group, body, light, x: 0, y: 0, height: 0 };
  });
  square.append(canvas);

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const compact = matchMedia("(max-width: 700px), (pointer: coarse)");
  const gl = renderer.getContext();
  const maxBufferSide = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  let raf = 0, previous = null, painted = -Infinity, cycle = 0;
  let visible = true, stopped = false, ready = false, dirty = true;
  let slowFrames = 0, performanceLimited = false, shaderFailed = false;
  renderer.debug.onShaderError = (context, program, vertex, fragment) => {
    shaderFailed = true;
    console.error("Capsule shader failed", context.getProgramInfoLog(program),
      context.getShaderInfoLog(vertex), context.getShaderInfoLog(fragment));
  };

  function layout(limited) {
    const frame = stage.getBoundingClientRect();
    const reference = square.getBoundingClientRect();
    if (!frame.width || !frame.height || !reference.height) return false;

    // Crop the backing buffer to the union of the two light supports. Use
    // the actual viewport for edge fade, even when the crop crosses the square.
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    let fade = 0;
    const { radius, halfSegment } = capsuleProfile;
    for (const pill of pills) {
      const box = pill.anchor.getBoundingClientRect();
      const style = getComputedStyle(pill.anchor);
      const transform = style.transform === "none" ? undefined : new DOMMatrixReadOnly(style.transform);
      // CSS's local Y axis ignores its scaleX mirror. Convert y-down to y-up.
      const angle = transform ? Math.atan2(transform.c, transform.d) : 0;
      const height = parseFloat(style.height);
      if (!(height > 0)) return false;
      pill.x = box.left + box.width / 2;
      pill.y = box.top + box.height / 2;
      pill.height = height;
      pill.group.rotation.z = angle;
      const extentX = (radius + shaftSettings.reach + halfSegment * Math.abs(Math.sin(angle))) * height + 2;
      const extentY = (radius + shaftSettings.reach + halfSegment * Math.abs(Math.cos(angle))) * height + 2;
      left = Math.min(left, pill.x - extentX);
      right = Math.max(right, pill.x + extentX);
      top = Math.min(top, pill.y - extentY);
      bottom = Math.max(bottom, pill.y + extentY);
      fade = Math.max(fade, 0.40 * height);
    }
    left = Math.max(frame.left, Math.floor(left));
    right = Math.min(frame.right, Math.ceil(right));
    top = Math.max(frame.top, Math.floor(top));
    bottom = Math.min(frame.bottom, Math.ceil(bottom));
    const width = right - left, height = bottom - top;
    if (width <= 0 || height <= 0) return false;
    const cx = (left + right) / 2, cy = (top + bottom) / 2;
    const unit = reference.height;

    for (const pill of pills) {
      pill.group.position.set((pill.x - cx) / unit, (cy - pill.y) / unit, 0);
      pill.group.scale.setScalar(pill.height / unit);
    }
    camera.left = -width / (2 * unit);
    camera.right = -camera.left;
    camera.bottom = -height / (2 * unit);
    camera.top = -camera.bottom;
    camera.updateProjectionMatrix();
    viewport.stageFromClip.value.set(
      width / (2 * frame.width), height / (2 * frame.height),
      (cx - frame.left) / frame.width - 0.5, 0.5 - (cy - frame.top) / frame.height,
    );
    viewport.edgeFade.value.set(fade / frame.width, fade / frame.height);

    canvas.style.left = `${left - reference.left}px`;
    canvas.style.top = `${top - reference.top}px`;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const budget = limited ? 440_000 : 1_150_000;
    const scale = Math.min(devicePixelRatio || 1, limited ? 1.25 : 1.5,
      Math.sqrt(budget / (width * height)), maxBufferSide / Math.max(width, height));
    const bufferWidth = Math.max(1, Math.floor(width * scale));
    const bufferHeight = Math.max(1, Math.floor(height * scale));
    if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
      renderer.setSize(bufferWidth, bufferHeight, false);
    }
    return true;
  }

  function draw(now) {
    raf = 0;
    if (stopped || document.hidden || !visible) return;
    const delta = previous === null ? 0 : now - previous;
    previous = now;
    if (!motion.matches) {
      animation.time.value += Math.min(delta, 80) / 1000;
      cycle = (cycle + tau * Math.min(delta, 80) / (1000 * fanPeriodSeconds)) % tau;
      if (!compact.matches && !performanceLimited) {
        slowFrames = delta > 26 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
        if (slowFrames >= 24) {
          performanceLimited = true;
          dirty = true;
        }
      }
    }
    const limited = compact.matches || performanceLimited;
    if (!dirty && !motion.matches && now - painted < (limited ? 31 : 15)) {
      schedule();
      return;
    }
    if (dirty && !layout(limited)) return;
    dirty = false;
    animation.cycle.value = motion.matches ? 0 : cycle;
    animation.phase.value = motion.matches ? 0.5 : 0.5 + 0.5 * Math.sin(cycle);
    if (motion.matches) animation.time.value = 0;

    try {
      renderer.render(scene, camera);
    } catch (error) {
      console.error("Capsule render failed", error);
      dispose();
      return;
    }
    if (shaderFailed || gl.isContextLost()) {
      dispose();
      return;
    }
    if (!ready) {
      stage.classList.add("capsule-webgl-active");
      ready = true;
    }
    painted = now;
    if (!motion.matches) schedule();
  }

  function schedule() {
    if (!raf && !stopped && visible && !document.hidden) raf = requestAnimationFrame(draw);
  }
  function pause() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    previous = null;
  }
  function invalidate() {
    dirty = true;
    schedule();
  }
  function onVisibilityChange() {
    if (document.hidden) pause();
    else schedule();
  }
  function onMotionChange() {
    pause();
    invalidate();
  }
  function onPageHide(event) {
    if (event.persisted) pause();
    else dispose();
  }
  function dispose() {
    if (stopped) return;
    stopped = true;
    pause();
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    stage.classList.remove("capsule-webgl-active");
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("resize", invalidate);
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("pageshow", schedule);
    canvas.removeEventListener("webglcontextlost", dispose);
    motion.removeEventListener("change", onMotionChange);
    compact.removeEventListener("change", invalidate);
    for (const { body, light } of pills) {
      body.material.dispose();
      light.material.dispose();
    }
    bodyGeometry.dispose();
    lightGeometry.dispose();
    renderer.dispose();
    canvas.remove();
  }

  const resizeObserver = new ResizeObserver(invalidate);
  resizeObserver.observe(stage);
  resizeObserver.observe(square);
  for (const anchor of anchors) resizeObserver.observe(anchor);
  const intersectionObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
    else pause();
  });
  intersectionObserver.observe(stage);
  canvas.addEventListener("webglcontextlost", dispose, { once: true });
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("resize", invalidate, { passive: true });
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("pageshow", schedule);
  motion.addEventListener("change", onMotionChange);
  compact.addEventListener("change", invalidate);
  schedule();
}
