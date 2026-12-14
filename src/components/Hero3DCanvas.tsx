import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const Hero3DCanvas: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(300, container.clientWidth || 520);
    const height = Math.max(280, container.clientHeight || 420);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.5, 6.4);

    // Procedural Studio Environment Map
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // 3-Point Studio Lighting Rig
    const keyLight = new THREE.DirectionalLight('#FFE5A3', 2.5);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight('#38BDF8', '#2A0518', 1.1);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight('#E879F9', 1.9);
    rimLight.position.set(-5, -2, -4);
    scene.add(rimLight);

    // Composite 7-part NEXORA Architectural Tech Assembly
    const assembly = new THREE.Group();
    scene.add(assembly);

    const obsidianMat = new THREE.MeshPhysicalMaterial({
      color: '#2B081B',
      metalness: 0.72,
      roughness: 0.2,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    });

    const goldMat = new THREE.MeshPhysicalMaterial({
      color: '#F2B94B',
      metalness: 0.94,
      roughness: 0.16,
      clearcoat: 0.55,
    });

    const cobaltMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: '#1D4ED8',
      emissiveIntensity: 0.75,
      metalness: 0.65,
      roughness: 0.22,
    });

    const violetMat = new THREE.MeshStandardMaterial({
      color: '#E879F9',
      emissive: '#A21CAF',
      emissiveIntensity: 0.5,
      metalness: 0.6,
      roughness: 0.28,
    });

    // 1. Primary architectural octahedron core
    const coreGeo = new THREE.OctahedronGeometry(1.15, 0);
    const coreMesh = new THREE.Mesh(coreGeo, obsidianMat);
    assembly.add(coreMesh);

    // 2. Royal Gold wireframe geometric cage
    const cageGeo = new THREE.IcosahedronGeometry(1.52, 0);
    const cageEdges = new THREE.EdgesGeometry(cageGeo);
    const cageLines = new THREE.LineSegments(
      cageEdges,
      new THREE.LineBasicMaterial({ color: '#F2B94B', transparent: true, opacity: 0.9 }),
    );
    assembly.add(cageLines);

    // 3. Outer equatorial precision ring
    const eqRingGeo = new THREE.TorusGeometry(2.05, 0.048, 16, 72);
    const eqRing = new THREE.Mesh(eqRingGeo, goldMat);
    eqRing.rotation.x = Math.PI / 2.6;
    assembly.add(eqRing);

    // 4. Secondary inclined electric blue orbit ring
    const blueRingGeo = new THREE.TorusGeometry(2.35, 0.025, 12, 72);
    const blueRing = new THREE.Mesh(blueRingGeo, cobaltMat);
    blueRing.rotation.set(-Math.PI / 3.2, Math.PI / 5, 0);
    assembly.add(blueRing);

    // 5. Inner magenta-violet telemetry ring
    const innerRingGeo = new THREE.TorusGeometry(1.75, 0.022, 12, 64);
    const innerRing = new THREE.Mesh(innerRingGeo, violetMat);
    innerRing.rotation.set(Math.PI / 4, -Math.PI / 3, 0);
    assembly.add(innerRing);

    // 6. Three gold bevelled satellite nodes on orbital ring
    const nodeGeo = new THREE.OctahedronGeometry(0.14, 0);
    const nodeGroup = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3;
      const node = new THREE.Mesh(nodeGeo, goldMat);
      node.position.set(Math.cos(angle) * 2.05, 0, Math.sin(angle) * 2.05);
      nodeGroup.add(node);
    }
    nodeGroup.rotation.x = Math.PI / 2.6;
    assembly.add(nodeGroup);

    // 7. Instanced orbital data points
    const starCount = 32;
    const starGeo = new THREE.BoxGeometry(0.055, 0.055, 0.055);
    const starMesh = new THREE.InstancedMesh(starGeo, cobaltMat, starCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < starCount; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / starCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 2.65 + (i % 3) * 0.22;
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.72,
        r * Math.sin(phi) * Math.sin(theta),
      );
      dummy.rotation.set(i * 0.4, i * 0.7, 0);
      dummy.updateMatrix();
      starMesh.setMatrixAt(i, dummy.matrix);
    }
    starMesh.computeBoundingSphere();
    assembly.add(starMesh);

    const pointerTarget = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      pointerTarget.x = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 0.6;
      pointerTarget.y = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 0.4;
    };
    container.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(280, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) return;
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 8);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 80);
            }
          };
          frameId = window.setTimeout(poll, 8);
          return;
        }
      } catch {
        // Fallback if WebGL1 context
      }
      frameId = window.setTimeout(cb, 90);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!prefersReducedMotion) {
        coreMesh.rotation.y += dt * 0.35;
        coreMesh.rotation.x += dt * 0.15;
        cageLines.rotation.y -= dt * 0.22;
        eqRing.rotation.z += dt * 0.28;
        nodeGroup.rotation.z += dt * 0.28;
        blueRing.rotation.z -= dt * 0.18;
        innerRing.rotation.y += dt * 0.24;
        starMesh.rotation.y += dt * 0.08;
      }

      assembly.rotation.y = THREE.MathUtils.damp(assembly.rotation.y, pointerTarget.x, 4, dt);
      assembly.rotation.x = THREE.MathUtils.damp(assembly.rotation.x, pointerTarget.y, 4, dt);

      renderer.render(scene, camera);

      if (!prefersReducedMotion) {
        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      container.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      envTex.dispose();
      coreGeo.dispose();
      cageGeo.dispose();
      cageEdges.dispose();
      eqRingGeo.dispose();
      blueRingGeo.dispose();
      innerRingGeo.dispose();
      nodeGeo.dispose();
      starGeo.dispose();
      obsidianMat.dispose();
      goldMat.dispose();
      cobaltMat.dispose();
      violetMat.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="nexora-hero-3d"
      aria-label="Interactive 3D NEXORA Technology Architecture Model"
      className="w-full h-[320px] sm:h-[380px] lg:h-[430px] relative select-none"
    />
  );
};
