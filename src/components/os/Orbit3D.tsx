"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Orbit2D, { type OrbitClient } from "./Orbit2D";

// Órbita 3D: a BRJ é o sol, cada cliente é um planeta na própria órbita e os serviços são as luas.
// Cor do halo = saúde · tamanho = mensalidade · anel da órbita = momento (onboarding, ativo, pausado).

const LEVEL = { ok: "#34d399", atencao: "#fbbf24", risco: "#f87171" } as const;
const SERVICE_COLOR: Record<string, string> = {
  SOCIAL_MEDIA: "#a78bfa",
  TRAFEGO: "#38bdf8",
  GMN: "#4ade80",
  LANDING_PAGE: "#f472b6",
  CQC: "#facc15",
  SOFIA: "#fb923c",
  AGENTE_META: "#fb923c",
  POSICIONAMENTO: "#c4b5fd",
  CAPTACAO: "#e879f9",
};
const SERVICE_LABEL: Record<string, string> = {
  SOCIAL_MEDIA: "social media",
  TRAFEGO: "tráfego",
  GMN: "GMN",
  LANDING_PAGE: "landing page",
  CQC: "CQC",
  SOFIA: "SOFIA",
  AGENTE_META: "agente meta",
  POSICIONAMENTO: "posicionamento",
  CAPTACAO: "captação",
};
// Cores dos planetas quando o cliente não tem cor cadastrada (tons de "sistema solar")
const PLANET_PALETTE = ["#d6a76b", "#6ea8d8", "#c9744e", "#9fb8c9", "#d9c08c", "#7fb39a", "#b98fd0", "#e0896d", "#8fa4e8", "#c7b299"];
const ORBIT_COLOR: Record<string, { hex: string; opacity: number }> = {
  ONBOARDING: { hex: "#a78bfa", opacity: 0.55 },
  ATIVO: { hex: "#ffffff", opacity: 0.13 },
  PAUSADO: { hex: "#fbbf24", opacity: 0.35 },
};

type Cmd = { paused: boolean; speed: number; labels: boolean; reset: () => void };

export default function Orbit3D({ clients }: { clients: (OrbitClient & { color?: string | null })[] }) {
  const router = useRouter();
  const mount = useRef<HTMLDivElement>(null);
  const cmd = useRef<Cmd>({ paused: false, speed: 1, labels: true, reset: () => undefined });
  const [hover, setHover] = useState<{ c: OrbitClient; x: number; y: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [labels, setLabels] = useState(true);
  const [noGL, setNoGL] = useState(false);

  useEffect(() => {
    cmd.current.paused = paused;
    cmd.current.speed = speed;
    cmd.current.labels = labels;
  }, [paused, speed, labels]);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setPaused(true);
  }, []);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => undefined as void;

    (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      const { CSS2DRenderer, CSS2DObject } = await import("three/examples/jsm/renderers/CSS2DRenderer.js");
      if (disposed || !mount.current) return;
      const el = mount.current;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      } catch {
        setNoGL(true);
        return;
      }
      const size = () => {
        const w = el.clientWidth;
        return { w, h: Math.max(440, Math.min(780, Math.round(w * 0.62))) };
      };
      let { w, h } = size();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(w, h);
      renderer.domElement.style.display = "block";
      el.appendChild(renderer.domElement);

      const labelRenderer = new CSS2DRenderer();
      labelRenderer.setSize(w, h);
      Object.assign(labelRenderer.domElement.style, { position: "absolute", top: "0", left: "0", pointerEvents: "none" });
      el.appendChild(labelRenderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, w / h, 1, 4000);

      // ---------- ordem das órbitas: onboarding perto do sol, depois ativos (maior mensalidade primeiro), pausados por fora
      const rank = { ONBOARDING: 0, ATIVO: 1, PAUSADO: 2 } as Record<string, number>;
      const list = [...clients].sort((a, b) => (rank[a.status] ?? 1) - (rank[b.status] ?? 1) || b.mrr - a.mrr);
      const n = list.length;
      const gap = Math.max(11, Math.min(22, 260 / Math.max(1, n)));
      const R0 = 46;
      const maxR = R0 + Math.max(0, n - 1) * gap;
      const maxMrr = Math.max(1, ...list.map((c) => c.mrr));

      const home = new THREE.Vector3(0, maxR * 0.95, maxR * 1.85);
      camera.position.copy(home);
      camera.lookAt(0, 0, 0);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.enablePan = false;
      controls.minDistance = 70;
      controls.maxDistance = maxR * 3.2;
      controls.maxPolarAngle = Math.PI * 0.82;
      controls.rotateSpeed = 0.6;
      cmd.current.reset = () => {
        camera.position.copy(home);
        controls.target.set(0, 0, 0);
        controls.update();
      };

      const disposables: { dispose: () => void }[] = [];
      const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x);

      // ---------- luz
      scene.add(new THREE.AmbientLight(0x8080a0, 0.55));
      const sunLight = new THREE.PointLight(0xffffff, 3.2, 0, 0);
      scene.add(sunLight);

      // ---------- textura de brilho (gradiente radial)
      const glowTex = (inner: string, outer: string) => {
        const c = document.createElement("canvas");
        c.width = c.height = 128;
        const g = c.getContext("2d")!;
        const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grd.addColorStop(0, inner);
        grd.addColorStop(0.35, outer);
        grd.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
        return keep(new THREE.CanvasTexture(c));
      };

      // ---------- estrelas
      const starGeo = keep(new THREE.BufferGeometry());
      const pts: number[] = [];
      for (let i = 0; i < 1800; i++) {
        const r = maxR * 4 + Math.random() * maxR * 4;
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        pts.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th));
      }
      starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      const stars = new THREE.Points(starGeo, keep(new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.55 })));
      scene.add(stars);

      // ---------- sol (BRJ)
      const sun = new THREE.Mesh(keep(new THREE.SphereGeometry(17, 48, 48)), keep(new THREE.MeshBasicMaterial({ color: 0xc4b5fd })));
      scene.add(sun);
      const glowA = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowTex("rgba(196,181,253,0.95)", "rgba(139,92,246,0.35)"), blending: THREE.AdditiveBlending, depthWrite: false })));
      glowA.scale.set(95, 95, 1);
      scene.add(glowA);
      const glowB = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowTex("rgba(167,139,250,0.35)", "rgba(109,40,217,0.12)"), blending: THREE.AdditiveBlending, depthWrite: false })));
      glowB.scale.set(190, 190, 1);
      scene.add(glowB);
      const sunLabel = document.createElement("div");
      sunLabel.className = "orbit3d-sun";
      sunLabel.innerHTML = `<b>brj</b> mídias`;
      const sunObj = new CSS2DObject(sunLabel);
      sunObj.position.set(0, -30, 0);
      sun.add(sunObj);

      // ---------- planetas
      type Planet = {
        c: OrbitClient;
        pivot: InstanceType<typeof THREE.Group>;
        body: InstanceType<typeof THREE.Mesh>;
        holder: InstanceType<typeof THREE.Group>;
        r: number;
        omega: number;
        phase: number;
        moons: { m: InstanceType<typeof THREE.Mesh>; r: number; w: number; p: number; tilt: number }[];
        label: HTMLDivElement;
      };
      const planets: Planet[] = [];
      const pickables: InstanceType<typeof THREE.Mesh>[] = [];

      list.forEach((c, i) => {
        const r = R0 + i * gap;
        const pivot = new THREE.Group();
        // inclinação pequena e diferente por órbita: dá a sensação de profundidade do sistema solar
        pivot.rotation.x = ((i % 5) - 2) * 0.035;
        pivot.rotation.z = (((i * 7) % 5) - 2) * 0.03;
        scene.add(pivot);

        const oc = ORBIT_COLOR[c.status] ?? ORBIT_COLOR.ATIVO;
        const curve = new THREE.EllipseCurve(0, 0, r, r, 0, Math.PI * 2);
        const ringGeo = keep(new THREE.BufferGeometry().setFromPoints(curve.getPoints(160).map((p) => new THREE.Vector3(p.x, 0, p.y))));
        const ring = new THREE.LineLoop(ringGeo, keep(new THREE.LineBasicMaterial({ color: oc.hex, transparent: true, opacity: oc.opacity })));
        pivot.add(ring);

        const holder = new THREE.Group();
        pivot.add(holder);
        const pr = 3.2 + Math.sqrt(c.mrr / maxMrr) * 6.5;
        const color = new THREE.Color((c as OrbitClient & { color?: string | null }).color || PLANET_PALETTE[i % PLANET_PALETTE.length]);
        const body = new THREE.Mesh(
          keep(new THREE.SphereGeometry(pr, 40, 40)),
          keep(new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.08, emissive: color, emissiveIntensity: 0.12 }))
        );
        body.userData.id = c.id;
        holder.add(body);
        pickables.push(body);

        const halo = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowTex(LEVEL[c.level] + "00", LEVEL[c.level] + "cc"), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
        halo.scale.set(pr * 4.4, pr * 4.4, 1);
        holder.add(halo);

        // cliente em onboarding ganha um anel (como Saturno)
        if (c.status === "ONBOARDING") {
          const sat = new THREE.Mesh(keep(new THREE.RingGeometry(pr * 1.45, pr * 1.85, 48)), keep(new THREE.MeshBasicMaterial({ color: 0xa78bfa, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })));
          sat.rotation.x = Math.PI / 2.4;
          holder.add(sat);
        }

        const moons = c.services.map((s, k) => {
          const m = new THREE.Mesh(keep(new THREE.SphereGeometry(0.95, 16, 16)), keep(new THREE.MeshStandardMaterial({ color: SERVICE_COLOR[s] ?? "#a1a1aa", emissive: SERVICE_COLOR[s] ?? "#a1a1aa", emissiveIntensity: 0.45 })));
          holder.add(m);
          return { m, r: pr + 3 + k * 1.7, w: 1.6 - k * 0.18, p: k * 1.9, tilt: 0.35 * ((k % 3) - 1) };
        });

        const label = document.createElement("div");
        label.className = "orbit3d-label";
        label.textContent = c.name.length > 22 ? c.name.slice(0, 21) + "…" : c.name;
        const lo = new CSS2DObject(label);
        lo.position.set(0, -(pr + 5), 0);
        holder.add(lo);

        planets.push({
          c,
          pivot,
          body,
          holder,
          r,
          // mais perto do sol = mais rápido (proporção de Kepler, suavizada)
          omega: 0.32 * Math.pow(R0 / r, 1.2),
          phase: i * 2.39996,
          moons,
          label,
        });
      });

      // ---------- interação
      const ray = new THREE.Raycaster();
      const mouse = new THREE.Vector2();
      let hovered: Planet | null = null;
      let down: { x: number; y: number } | null = null;

      const pick = (ev: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
        ray.setFromCamera(mouse, camera);
        const hit = ray.intersectObjects(pickables, false)[0];
        return { p: hit ? planets.find((pl) => pl.body === hit.object) ?? null : null, x: ev.clientX - rect.left, y: ev.clientY - rect.top };
      };
      const onMove = (ev: PointerEvent) => {
        const { p, x, y } = pick(ev);
        if (p !== hovered) {
          if (hovered) hovered.holder.scale.setScalar(1);
          hovered = p;
          if (p) p.holder.scale.setScalar(1.3);
        }
        renderer.domElement.style.cursor = p ? "pointer" : "grab";
        setHover(p ? { c: p.c, x, y } : null);
      };
      const onDown = (ev: PointerEvent) => (down = { x: ev.clientX, y: ev.clientY });
      const onUp = (ev: PointerEvent) => {
        if (!down) return;
        const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
        down = null;
        if (moved > 5) return;
        const { p } = pick(ev);
        if (p) router.push(`/clientes/${p.c.id}`);
      };
      const onLeave = () => {
        if (hovered) hovered.holder.scale.setScalar(1);
        hovered = null;
        setHover(null);
      };
      renderer.domElement.addEventListener("pointermove", onMove);
      renderer.domElement.addEventListener("pointerdown", onDown);
      renderer.domElement.addEventListener("pointerup", onUp);
      renderer.domElement.addEventListener("pointerleave", onLeave);

      // ---------- animação
      const clock = new THREE.Clock();
      let t = 0;
      let raf = 0;
      const tmp = new THREE.Vector3();
      const loop = () => {
        raf = requestAnimationFrame(loop);
        const dt = Math.min(0.05, clock.getDelta());
        // planeta com o mouse em cima para de andar (fica fácil de clicar)
        if (!cmd.current.paused && !hovered) t += dt * cmd.current.speed;
        const tt = clock.elapsedTime;
        for (const p of planets) {
          const a = p.phase + t * p.omega;
          p.holder.position.set(Math.cos(a) * p.r, 0, Math.sin(a) * p.r);
          p.body.rotation.y = tt * 0.4;
          for (const m of p.moons) {
            const ma = m.p + tt * m.w * (cmd.current.paused ? 0.25 : 1);
            m.m.position.set(Math.cos(ma) * m.r, Math.sin(ma) * m.r * m.tilt, Math.sin(ma) * m.r);
          }
          p.label.style.display = cmd.current.labels || p === hovered ? "" : "none";
          // rótulo atrás do sol fica apagado
          p.holder.getWorldPosition(tmp);
          p.label.style.opacity = tmp.distanceTo(camera.position) > camera.position.length() + 10 ? "0.35" : "1";
        }
        sun.rotation.y = tt * 0.1;
        stars.rotation.y = tt * 0.004;
        controls.update();
        renderer.render(scene, camera);
        labelRenderer.render(scene, camera);
      };
      loop();

      const ro = new ResizeObserver(() => {
        ({ w, h } = size());
        renderer.setSize(w, h);
        labelRenderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      });
      ro.observe(el);

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        renderer.domElement.removeEventListener("pointermove", onMove);
        renderer.domElement.removeEventListener("pointerdown", onDown);
        renderer.domElement.removeEventListener("pointerup", onUp);
        renderer.domElement.removeEventListener("pointerleave", onLeave);
        controls.dispose();
        disposables.forEach((d) => d.dispose());
        renderer.dispose();
        el.innerHTML = "";
      };
    })();

    return () => {
      disposed = true;
      cleanup();
    };
  }, [clients, router]);

  if (noGL) return <Orbit2D clients={clients} />;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button className="os-btn-ghost py-1" onClick={() => setPaused((p) => !p)}>{paused ? "▶ Girar" : "❚❚ Pausar"}</button>
        <div className="flex rounded-lg border border-white/10 p-0.5">
          {[0.5, 1, 2, 4].map((s) => (
            <button key={s} onClick={() => setSpeed(s)} className={`rounded-md px-2 py-0.5 text-xs ${speed === s ? "bg-white/10 text-white" : "text-zinc-400"}`}>
              {s}x
            </button>
          ))}
        </div>
        <button className="os-btn-ghost py-1" onClick={() => setLabels((l) => !l)}>{labels ? "Ocultar nomes" : "Mostrar nomes"}</button>
        <button className="os-btn-ghost py-1" onClick={() => cmd.current.reset()}>Centralizar</button>
        <span className="ml-auto text-xs text-zinc-500">Arraste para girar · role para aproximar · clique no planeta para abrir o cliente</span>
      </div>

      <div className="relative overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_center,#17112a_0%,#0b0b0f_70%)]">
        <div ref={mount} className="relative isolate w-full select-none" />
        {hover && (
          <div
            className="pointer-events-none absolute z-10 w-72 rounded-xl border border-white/10 bg-[#141414]/95 p-4 text-sm shadow-xl backdrop-blur"
            style={{ left: Math.min(hover.x + 16, (mount.current?.clientWidth ?? 600) - 300), top: Math.max(8, hover.y - 20) }}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white">{hover.c.name}</span>
              <span className="text-xs font-semibold" style={{ color: LEVEL[hover.c.level] }}>saúde {hover.c.score}</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {hover.c.services.map((s) => (
                <span key={s} className="rounded px-1.5 py-0.5 text-[10px] text-black" style={{ background: SERVICE_COLOR[s] ?? "#a1a1aa" }}>{SERVICE_LABEL[s] ?? s}</span>
              ))}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-y-1 text-xs">
              <dt className="text-zinc-500">Mensalidade</dt>
              <dd className="text-right text-zinc-200">{hover.c.mrr.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</dd>
              <dt className="text-zinc-500">Tarefas abertas</dt>
              <dd className="text-right text-zinc-200">{hover.c.openTasks}</dd>
              {hover.c.spend7 != null && (
                <>
                  <dt className="text-zinc-500">Anúncios 7d</dt>
                  <dd className="text-right text-zinc-200">{hover.c.spend7.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · {hover.c.results7} result.</dd>
                </>
              )}
            </dl>
            {hover.c.flags.length > 0 && (
              <ul className="mt-3 space-y-1 text-xs text-amber-200">
                {hover.c.flags.slice(0, 3).map((f) => <li key={f}>• {f}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400" /> halo verde: saudável</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> atenção</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-400" /> risco</span>
        <span className="text-zinc-600">|</span>
        <span>luas = serviços:</span>
        {Object.entries(SERVICE_LABEL).filter(([k]) => k !== "AGENTE_META").map(([k, v]) => (
          <span key={k} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: SERVICE_COLOR[k] }} /> {v}</span>
        ))}
        <span className="text-zinc-600">· anel roxo = em onboarding · órbita mais perto do sol = onboarding e maiores contratos · tamanho = mensalidade</span>
      </div>
    </div>
  );
}
