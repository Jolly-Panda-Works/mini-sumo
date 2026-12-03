import { AdaptiveResolution } from "../game/AdaptiveResolution";
import { useStepView, finishStep } from "./onboardingAnalytics";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { CanvasTexture, PlaneGeometry, SRGBColorSpace, Shape, type Group, type Mesh } from "three";
import { playRive, readRiveSample, sampleRiveTrack, type RiveSample } from "../game/riveMotion";
import { lerpAngle } from "@mini-sumo/shared";
import { createBody, DEFAULT_CONFIG, tryDash, type SimBody } from "@mini-sumo/sim";
import { settingsStore, touchControlsEnabled } from "../settings";
import { Arena } from "../game/Arena";
import { CameraRig } from "../game/CameraRig";
import { themeFor } from "../game/arenaThemes";
import { SumoModel, useSumoParts } from "../game/SumoModel";
import { Effects } from "../game/Effects";
import { Callouts } from "../game/Callouts";
import { dustBus, hitStop, lastDashAt, lastHitAt, lastHit, slowMo, timeScale } from "../game/effectsBus";
import { practiceDash, practiceImpact, practiceSuccess } from "../game/practiceEffects";
import { useStore } from "../store";
import { useMediaQuery } from "../useMediaQuery";
import { PRACTICE_PATROL_RADIUS, steerPracticeOpponent, stepPracticeBodies } from "../game/practicePhysics";
import { GreenArtButton } from "./ArtButtons";
import { Dialog } from "./Dialog";
import { PandaCoach } from "./PandaCoach";
import { DashModeChoice } from "./DashModeChoice";
import { dashFeel } from "../game/dashFeel";

const KEYS: Record<string, [number, number]> = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const MOVE_TARGET = { x: 1, z: 1.5, radius: 0.85 };

const GUIDE_WIDTH = 0.40;
const GUIDE_SPACING = 0.40;
const MAX_GUIDE_ARROWS = Math.ceil((DEFAULT_CONFIG.arenaRadius + DEFAULT_CONFIG.eliminationTolerance) * 2 / GUIDE_SPACING);
const GUIDE_SLOTS = Array.from({ length: MAX_GUIDE_ARROWS }, (_, index) => index);

const guideArrow = new Shape()
  .moveTo(-0.43, -0.13).lineTo(0.04, -0.13).lineTo(0.04, -0.32)
  .lineTo(0.55, 0).lineTo(0.04, 0.32).lineTo(0.04, 0.13)
  .lineTo(-0.43, 0.13).closePath();

interface Practice {
  me: SimBody; opponent: SimBody; keys: Set<string>; touch: { x: number; y: number };
  time: number; moved: number; aimedDash: boolean; hitTarget: boolean; step: number; done: boolean; falls: number;
}
function reset(p: Practice, step: number) {
  Object.assign(p.me, createBody("tutorial-you", step === 2 ? 1.5 : -1.5, 0, 0));
  Object.assign(p.opponent, createBody("tutorial-coach", step === 2 ? PRACTICE_PATROL_RADIUS : 1.5, 0, Math.PI));
  if (p.step !== step) p.falls = 0;
  p.moved = 0; p.aimedDash = false; p.hitTarget = false; p.keys.clear(); p.touch = { x: 0, y: 0 }; p.done = false; p.step = step;
  for (const id of [p.me.id, p.opponent.id]) { lastDashAt.delete(id); lastHitAt.delete(id); lastHit.delete(id); }
}
function vector(p: Practice) {
  let { x, y } = p.touch;
  for (const key of p.keys) { const v = KEYS[key]; if (v) { x += v[0]; y += v[1]; } }
  const len = Math.hypot(x, y);
  return len > 1 ? { x: x / len, y: y / len } : { x, y };
}
function requestPracticeDash(p: Practice) {
  if (p.step === 0 || p.step >= 3 || p.done) return;
  const v = vector(p);
  p.me.inputX = v.x; p.me.inputY = v.y;
  // Practice dash: always available, never recharging (and never blocked by a stun).
  p.me.stunnedUntil = 0;
  if (tryDash(p.me, p.time, DEFAULT_CONFIG, 0)) {
    p.aimedDash = true;
    practiceDash(p.me.id, p.me.x, p.me.y);
  }
}

function Wrestler({ body, color, p }: { body: SimBody; color: string; p: Practice }) {
  const parts = useSumoParts();
  const fall = useRef(0);
  useFrame(({ clock }, delta) => {
    const root = parts.root.current, torso = parts.torso.current;
    if (!root || !torso) return;
    const dt = Math.min(delta, 0.05), now = performance.now();
    const outside = Math.hypot(body.x, body.y) > DEFAULT_CONFIG.arenaRadius + DEFAULT_CONFIG.eliminationTolerance;
    fall.current += ((outside ? 1 : 0) - fall.current) * (1 - Math.exp(-8 * dt));
    root.position.set(body.x, -fall.current * 1.6, body.y);
    root.rotation.y = lerpAngle(root.rotation.y, Math.atan2(Math.cos(body.angle), Math.sin(body.angle)), 1 - Math.exp(-18 * dt));
    root.rotation.z = fall.current * 0.8;
    if (parts.ring.current) parts.ring.current.visible = !outside;
    const speed = Math.hypot(body.vx, body.vy);
    const walking = Math.min(1, speed / 4);
    const sinceDash = (now - (lastDashAt.get(body.id) ?? -1e9)) / 1000;
    const feel = dashFeel(sinceDash);
    parts.dashStrength.current = feel.tint;
    torso.position.z = feel.offset;
    const sinceHit = (now - (lastHitAt.get(body.id) ?? -1e9)) / 1000;
    const strength = Math.min(1, (lastHit.get(body.id)?.strength ?? 0) / 10);
    const squash = sinceHit < 0.65 ? Math.exp(-6 * sinceHit) * Math.cos(sinceHit * 24) * strength * 0.4 : 0;
    const dash = p.time < body.dashEndsAt;
    const windup = sinceDash < 0.025 ? (1 - sinceDash / 0.025) * 0.2 : 0;
    torso.scale.set(1 + squash + windup, 1 - squash * 0.65 - windup, dash ? 1.2 : 1);
    const stunned = p.time < (body.stunnedUntil ?? 0);
    torso.rotation.x = (dash ? 0.28 : walking * 0.1) + feel.lean;
    torso.rotation.z = stunned ? Math.sin(clock.elapsedTime * 20) * 0.15 : 0;
    torso.position.y = 0.3 + Math.abs(Math.sin(clock.elapsedTime * 14)) * walking * 0.06;
    if (parts.armL.current) parts.armL.current.rotation.x = Math.sin(clock.elapsedTime * 14) * walking * 0.25 - (dash ? 0.5 : 0);
    if (parts.armR.current) parts.armR.current.rotation.x = -Math.sin(clock.elapsedTime * 14) * walking * 0.25 - (dash ? 0.5 : 0);
  });
  return <SumoModel parts={parts} color={color} />;
}

function MovementGuide({ p }: { p: Practice }) {
  const arrow = useRef<Group>(null);
  const arrows = useRef<(Mesh | null)[]>([]);
  const cells = useMemo(() => [44, 83, 122].map((center) => {
    const geometry = new PlaneGeometry(GUIDE_WIDTH, 0.87);
    const uv = geometry.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (center + (uv.getX(i) - 0.5) * 39) / 174);
    return geometry;
  }), []);

  useEffect(() => () => cells.forEach((cell) => cell.dispose()), [cells]);
  const target = useRef<Group>(null);
  const targetMotion = useRef<RiveSample[]>([]);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [texture, setTexture] = useState<CanvasTexture | null>(null);

  useEffect(() => {
    if (!reduceMotion) void sampleRiveTrack("Interface Cue", "Cue", 0.4, 24).then((track) => { targetMotion.current = track; }).catch(() => {});
    const canvas = document.createElement("canvas");
    canvas.width = 174;
    canvas.height = 84;
    const guideTexture = new CanvasTexture(canvas);
    guideTexture.colorSpace = SRGBColorSpace;
    let ready = false;
    const stop = playRive("Tutorial Guide", {
      canvas,
      loop: true,
      still: reduceMotion,
      update() {
        guideTexture.needsUpdate = true;
        if (!ready) {
          ready = true;
          setTexture(guideTexture);
        }
      },
    });
    return () => { stop(); guideTexture.dispose(); };
  }, [reduceMotion]);

  useFrame(({ clock }) => {
    const targetCue = !p.done && !reduceMotion ? readRiveSample(targetMotion.current, (clock.elapsedTime % 1.65) / 0.4) : undefined;
    target.current?.scale.setScalar(targetCue?.scale ?? 1);
    const guide = arrow.current;
    if (!guide) return;
    const marker = p.step === 0;
    const dx = (marker ? MOVE_TARGET.x : p.opponent.x) - p.me.x;
    const dz = (marker ? MOVE_TARGET.z : p.opponent.y) - p.me.y;
    const distance = Math.hypot(dx, dz);
    const start = 1.10;
    const end = distance - (marker ? MOVE_TARGET.radius + 0.10 : 1.10);
    const gap = end - start;
    guide.visible = !p.done && gap >= GUIDE_WIDTH;
    if (!guide.visible) return;

    guide.position.set(p.me.x, 0.075, p.me.y);
    guide.rotation.y = -Math.atan2(dz, dx);
    const count = Math.min(MAX_GUIDE_ARROWS, 1 + Math.floor((gap - GUIDE_WIDTH + 1e-6) / GUIDE_SPACING));
    const spacing = count > 1 ? (gap - GUIDE_WIDTH) / (count - 1) : 0;
    const first = start + (count > 1 ? GUIDE_WIDTH : gap) / 2;
    arrows.current.forEach((mesh, index) => {
      if (!mesh) return;
      mesh.visible = index < count;
      if (mesh.visible) mesh.position.x = first + index * spacing;
    });
  });

  return <>
    {p.step === 0 && <group ref={target} position={[MOVE_TARGET.x, 0.06, MOVE_TARGET.z]} rotation-x={-Math.PI / 2}>
      <mesh>
        <circleGeometry args={[MOVE_TARGET.radius, 36]} />
        <meshBasicMaterial color="#b4e5ff" />
      </mesh>
      <mesh position-z={0.005}>
        <ringGeometry args={[0.59, MOVE_TARGET.radius, 36]} />
        <meshBasicMaterial color="#105d9d" />
      </mesh>
    </group>}
    <group ref={arrow} visible={false}>
      {GUIDE_SLOTS.map((index) => texture ? (
        <mesh key={`rive-${index}`} ref={(mesh) => { arrows.current[index] = mesh; }} rotation-x={-Math.PI / 2} geometry={cells[index % cells.length]} visible={false}>
          <meshBasicMaterial map={texture} color="#ffffff" transparent alphaTest={0.02} depthWrite={false} />
        </mesh>
      ) : (
        <mesh key={`fallback-${index}`} ref={(mesh) => { arrows.current[index] = mesh; }} rotation-x={-Math.PI / 2} scale={0.37} visible={false}>
          <shapeGeometry args={[guideArrow]} />
          <meshBasicMaterial color="#105d9d" />
        </mesh>
      ))}
    </group>
  </>;
}

function PracticeScene({ p, complete, fall, feedback }: { p: Practice; complete: () => void; fall: (skipped: boolean) => void; feedback: (text: string) => void }) {
  const lastImpact = useRef(-Infinity);
  const lastTrail = useRef(0);
  useFrame((_, delta) => {
    if (document.hidden) return;
    if (performance.now() < hitStop.until) return;
    const dt = Math.min(delta, 1 / 30) * timeScale();
    const v = vector(p);
    p.me.inputX = p.done ? 0 : v.x; p.me.inputY = p.done ? 0 : v.y;
    if (p.step === 2) steerPracticeOpponent(p.opponent, p.done || performance.now() - lastImpact.current < 420);
    const beforeX = p.me.x, beforeY = p.me.y;
    p.time = stepPracticeBodies(p.me, p.step > 0 ? p.opponent : null, dt, p.time, DEFAULT_CONFIG, (hit) => {
      if (p.aimedDash && p.time < p.me.dashEndsAt + 100 && hit.strength > 2) p.hitTarget = true;
      if (performance.now() - lastImpact.current < 180) return;
      lastImpact.current = performance.now();
      practiceImpact(hit, p.step === 1);
      if (!p.done) feedback(p.step === 1 ? "Nice hit! That's how a dash lands." : "Good push! Keep the blue wrestler moving toward the rope.");
    });
    p.moved += Math.hypot(p.me.x - beforeX, p.me.y - beforeY);
    if (p.time < p.me.dashEndsAt && p.time - lastTrail.current > 45) {
      lastTrail.current = p.time;
      dustBus.emit({ x: p.me.x, y: p.me.y, count: 3, speed: 0.8 });
    }
    const goal = p.step === 0 ? Math.hypot(p.me.x - MOVE_TARGET.x, p.me.y - MOVE_TARGET.z) < MOVE_TARGET.radius : p.step === 1 ? p.hitTarget : Math.hypot(p.opponent.x, p.opponent.y) > DEFAULT_CONFIG.arenaRadius + DEFAULT_CONFIG.eliminationTolerance;
    if (!p.done && Math.hypot(p.me.x, p.me.y) > DEFAULT_CONFIG.arenaRadius + DEFAULT_CONFIG.eliminationTolerance) {
      if (p.step === 2) {
        p.falls += 1;
        const skipped = p.falls >= 2;
        if (skipped) p.done = true;
        else reset(p, p.step);
        fall(skipped);
      } else {
        reset(p, p.step);
        feedback("Stay inside the straw rope! No penalty here — try again.");
      }
      return;
    }
    if (!p.done && goal) {
      p.done = true;
      practiceSuccess(p.step === 2 ? p.opponent.x : p.me.x, p.step === 2 ? p.opponent.y : p.me.y, p.step === 2);
      complete();
    }
  });
  return <>
    <Arena theme={themeFor("training")} />
    <MovementGuide p={p} />
    <Wrestler body={p.me} color="#E2443A" p={p} />
    {p.step > 0 && <Wrestler body={p.opponent} color="#3D7FE0" p={p} />}
    <Effects /><Callouts />
  </>;
}

export function Tutorial() {
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [coachMessage, setCoachMessage] = useState("");
  const [completionOpen, setCompletionOpen] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const settings = useStore(settingsStore);
  const touch = touchControlsEnabled(settings.touchControls);
  const p = useMemo<Practice>(() => ({ me: createBody("tutorial-you", -1.5, 0), opponent: createBody("tutorial-coach", 1.5, 0, Math.PI), keys: new Set(), touch: { x: 0, y: 0 }, time: 0, moved: 0, aimedDash: false, hitTarget: false, step: 0, done: false, falls: 0 }), []);
  const stick = useRef<number | null>(null);
  const dashPointer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  useEffect(() => () => {
    for (const id of [p.me.id, p.opponent.id]) { lastDashAt.delete(id); lastHitAt.delete(id); lastHit.delete(id); }
    hitStop.until = 0;
    slowMo.until = 0;
  }, [p]);
  useEffect(() => {
    if (!done || step !== 2) return;
    const timer = window.setTimeout(() => setCompletionOpen(true), skipped ? 850 : 1800);
    return () => window.clearTimeout(timer);
  }, [done, step, skipped]);
  const begin = () => requestPracticeDash(p);
  useStepView("practice_" + step);
  const changeStep = (next: number) => { finishStep("practice_" + step, next === 3 && (!done || skipped) ? "skipped" : "completed"); reset(p, next); setCoachMessage(""); setDone(false); setStep(next); setKnob({ x: 0, y: 0 }); };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code in KEYS) { e.preventDefault(); if (!e.repeat) p.keys.add(e.code); }
      if (e.code === "Space") { e.preventDefault(); if (!e.repeat) begin(); }
    };
    const up = (e: KeyboardEvent) => { p.keys.delete(e.code); };
    const clear = () => { p.keys.clear(); p.touch = { x: 0, y: 0 }; stick.current = null; dashPointer.current = null; setKnob({ x: 0, y: 0 }); };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", clear); document.addEventListener("visibilitychange", clear);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", clear); document.removeEventListener("visibilitychange", clear); };
  }, [p]);
  const moveStick = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    let x = (e.clientX - rect.left - rect.width / 2) / 40, y = (e.clientY - rect.top - rect.height / 2) / 40;
    const len = Math.hypot(x, y); if (len > 1) { x /= len; y /= len; }
    p.touch = { x, y }; setKnob({ x: x * 35, y: y * 35 });
  };
  const finish = (dashMode: "manual" | "auto") => { finishStep("practice_3"); settingsStore.update({ dashMode, tutorialCompleted: true }); };
  const chooseDashMode = () => {
    setCompletionOpen(false);
    changeStep(3);
  };
  const persian = import.meta.env.VITE_STORE === "bazaar" || import.meta.env.VITE_STORE === "myket";
  const practiceMore = persian ? "بیشتر تمرین کن تا دفعهٔ بعد پیروز بشی." : "Practise a bit more and try for a win next time.";
  const onRingOut = (skip: boolean) => {
    stick.current = null;
    dashPointer.current = null;
    setKnob({ x: 0, y: 0 });
    if (skip) {
      setSkipped(true);
      setDone(true);
    } else {
      setCoachMessage(persian ? "یه فرصت دیگه داری. دوباره امتحان کن!" : "You have one more try!");
    }
  };
  const titles = [persian ? "به دایرهٔ آبی برو" : "Reach the blue circle", "Land your first dash", "Push them out!", "Choose your dash style"];
  const descriptions = [persian
    ? touch ? "با دستهٔ حرکت، فلش رو تا دایرهٔ آبی دنبال کن." : "با کلیدهای جهت، فلش رو تا دایرهٔ آبی دنبال کن."
    : touch ? "Use the joystick to follow the arrow to the blue circle." : "Use the arrow keys to follow the arrow to the blue circle.", persian ? (touch ? "فلش‌ها رو تا حریف آبی دنبال کن و دکمهٔ حمله رو بزن." : "فلش‌ها رو تا حریف آبی دنبال کن و با کلید فاصله حمله کن.") : (touch ? "Follow the arrows to the blue wrestler, then tap DASH." : "Follow the arrows to the blue wrestler, then press Space to dash."), persian ? "فلش‌ها رو تا حریف دنبال کن و از طناب بیرونش بنداز." : "Follow the arrows to the blue wrestler and push them past the rope.", "Nice work! How would you like to dash? You can change this anytime in Settings."];
  const pose = done || step === 3 ? "cheer" : step === 0 ? "welcome" : "aim";
  const successMessage = ["Perfect footwork! Let's try a dash.", "Great hit! Feel that impact? Now let's win a bout.", "Ring out! You're ready for your first match."][step];
  return <section className="tutorial" aria-label="Learn to play Mini Sumo" onContextMenu={(e) => e.preventDefault()}>
    {step < 3 && <div className="tutorial__arena">
      <Canvas camera={{ fov: 48, position: [0, 16, 15] }} onCreated={({ camera }) => camera.lookAt(0, 0, 0)} dpr={[1, 1.5]} gl={{ antialias: !touch }}>
        {touch && <AdaptiveResolution />}
        <color attach="background" args={["#90cce9"]} /><hemisphereLight args={["#fff5df", "#6d4c2f", 2]} /><directionalLight position={[4, 10, 5]} intensity={2} />
        <PracticeScene key={step} p={p} complete={() => setDone(true)} fall={onRingOut} feedback={setCoachMessage} />
        <CameraRig orbit={false} />
      </Canvas>
    </div>}
    {step < 3 && <div className="tutorial__card">
      <div className="tutorial__guides"><PandaCoach key={pose} className={`tutorial__panda tutorial__panda--${pose}`} pose={done ? "celebrate" : step === 0 ? "ready" : step === 1 ? "reach" : "kick"} /></div>
      <div className="tutorial__copy">
        <span className="tutorial__step">{persian
          ? `مربی پاندا · مرحلهٔ ${(step + 1).toLocaleString("fa-IR")} از ۳`
          : `PANDA COACH · ${step + 1} / 3`}</span>
        <h2>{titles[step]}</h2>
        <p aria-live="polite">{skipped ? practiceMore : done ? successMessage : coachMessage || descriptions[step]}</p>
      </div>
    </div>}
    {completionOpen && <Dialog title={skipped ? (persian ? "ادامهٔ آموزش" : "Continue training") : "Training complete!"} className="tutorial-success" variant="sub" hideClose dismissible={false} onClose={chooseDashMode} footer={skipped ? <GreenArtButton label="CONTINUE" autoFocus onClick={chooseDashMode} /> : <button className="art art--great" autoFocus onClick={chooseDashMode} aria-label="Great! Let's play"><img src={`${import.meta.env.BASE_URL}ui/btn-great.webp`} alt="" draggable={false} /></button>}>
      <PandaCoach className="tutorial-success__panda" pose="celebrate" />
      <p>{skipped ? practiceMore : "You've mastered the basics! Step into the ring and put your skills to the test against real opponents."}</p>
    </Dialog>}
    {step === 3 && <Dialog title="Choose your dash" className="tutorial-dash-choice" variant="sub" hideClose dismissible={false} onClose={() => undefined} footer={<DashModeChoice value={settings.dashMode} onChange={finish} />}>
      <PandaCoach className="tutorial-success__panda" pose="present" />
      <p>How would you like to dash? You can change this later in Settings.</p>
      <p className="hint"><strong>Auto:</strong> dash toward nearby opponents when ready.<br /><strong>Manual:</strong> press the dash button or Space to dash.</p>
    </Dialog>}
    {step < 3 && <>
      <div className="tutorial__actions" aria-live="polite">
        {done && step < 2 ? <button className="tutorial__art-button tutorial__next" aria-label="Great! Continue" onClick={() => changeStep(step + 1)}><img src={`${import.meta.env.BASE_URL}ui/btn-start-blank.webp`} alt="" draggable={false} /><span>CONTINUE</span></button> : !done && <span>Try it in the ring</span>}
        {!done && <button className="tutorial__art-button tutorial__skip" aria-label="Skip practice" onClick={chooseDashMode}><img src={`${import.meta.env.BASE_URL}ui/label-empty.webp`} alt="" draggable={false} /><span>SKIP PRACTICE</span></button>}
      </div>
      {touch && !done && <div className={`tutorial__stick${step === 0 && knob.x === 0 && knob.y === 0 ? " tutorial__stick--hint" : ""}`} style={{ backgroundImage: `url(${import.meta.env.BASE_URL}hud/joy-base.webp)` }} role="application" aria-label="Practice joystick: drag to move"
        onPointerDown={(e) => { if (stick.current !== null) return; stick.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); moveStick(e); }}
        onPointerMove={(e) => { if (e.pointerId === stick.current) moveStick(e); }}
        onPointerUp={(e) => { if (e.pointerId !== stick.current) return; stick.current = null; p.touch = { x: 0, y: 0 }; setKnob({ x: 0, y: 0 }); }}
        onLostPointerCapture={() => { stick.current = null; p.touch = { x: 0, y: 0 }; setKnob({ x: 0, y: 0 }); }}
        onPointerCancel={() => { stick.current = null; p.touch = { x: 0, y: 0 }; setKnob({ x: 0, y: 0 }); }}>
        <img src={`${import.meta.env.BASE_URL}hud/joy-knob.webp`} style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} alt="" draggable={false} />
      </div>}
      {step > 0 && !done && <button className="tutorial__dash tutorial__dash--hint" aria-label="Press to dash"
        onPointerDown={(e) => { if (dashPointer.current !== null) return; dashPointer.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); begin(); }}
        onPointerUp={(e) => { if (e.pointerId !== dashPointer.current) return; dashPointer.current = null; }}
        onPointerCancel={() => { dashPointer.current = null; }}
        onLostPointerCapture={() => { dashPointer.current = null; }}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.repeat) begin(); }}><img src={`${import.meta.env.BASE_URL}hud/dash.webp`} alt="" draggable={false} /><span>DASH</span></button>}
    </>}
  </section>;
}
