import * as THREE from 'three';

/**
 * Injects a subtle, atmospheric Fresnel rim-light highlight into any Three.js r170
 * MeshStandardMaterial (works identically on Mesh and InstancedMesh).
 */
export function applyStylizedRimShader(
  mat: THREE.MeshStandardMaterial,
  rimColorHex: number,
  rimStrength = 0.28,
  rimPower = 2.8
): void {
  const rimCol = new THREE.Color(rimColorHex);
  const key = `cinematic-rim-${rimColorHex.toString(16)}-${rimStrength.toFixed(2)}-${rimPower.toFixed(1)}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimCol };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uRimPower = { value: rimPower };

    shader.fragmentShader =
      `uniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uRimPower;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      /* glsl */ `
      {
        vec3 _rimV = normalize(vViewPosition);
        vec3 _rimN = normalize(normal);
        float _fres = pow(1.0 - max(dot(_rimN, _rimV), 0.0), uRimPower);
        gl_FragColor.rgb += uRimColor * (_fres * uRimStrength);
      }
      #include <dithering_fragment>`
    );
  };
  mat.needsUpdate = true;
}

/**
 * Film-grade post-processing shader pass: subtle S-curve contrast,
 * warm-highlight / cool-shadow split toning, clean saturation, and soft vignette.
 */
export const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.24 },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.06 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uContrast;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Subtle S-curve contrast
      col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);

      // Gentle saturation boost
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Cinematic split-toning: cool steel shadows, warm golden highlights
      vec3 shadowTint = vec3(0.95, 0.98, 1.04);
      vec3 highlightTint = vec3(1.04, 1.00, 0.94);
      col *= mix(shadowTint, highlightTint, smoothstep(0.22, 0.85, luma));

      // Soft lens vignette framing the action
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 2.2;
      col *= clamp(vig, 0.65, 1.0);

      gl_FragColor = vec4(col, texel.a);
    }
  `,
};

export interface GateEnergyMaterial extends THREE.ShaderMaterial {
  uniforms: {
    uTime: { value: number };
    uColor: { value: THREE.Color };
    uAccentColor: { value: THREE.Color };
    uPunch: { value: number };
  };
}

/**
 * Sleek tactical military AR glass field barrier shader.
 */
export function createGateEnergyMaterial(positive: boolean): GateEnergyMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(positive ? 0x0b6ec7 : 0xc81e3e) },
      uAccentColor: { value: new THREE.Color(positive ? 0x7dd3fc : 0xfda4af) },
      uPunch: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uAccentColor;
      uniform float uPunch;
      varying vec2 vUv;

      void main() {
        float scan = smoothstep(0.75, 0.98, sin(vUv.y * 64.0 + uTime * 6.0) * 0.5 + 0.5);
        float gridX = smoothstep(0.96, 0.995, abs(sin(vUv.x * 3.14159 * 12.0)));
        float gridY = smoothstep(0.96, 0.995, abs(sin((vUv.y + uTime * 0.12) * 3.14159 * 8.0)));
        float grid = max(gridX, gridY) * 0.25;

        float edgeX = min(vUv.x, 1.0 - vUv.x);
        float edgeY = min(vUv.y, 1.0 - vUv.y);
        float edge = 1.0 - smoothstep(0.0, 0.055, min(edgeX, edgeY));

        float sweep = smoothstep(0.90, 1.0, sin((vUv.x * 1.4 + vUv.y * 0.8 - uTime * 0.85) * 3.14159));

        vec3 col = mix(uColor * 0.78, uAccentColor, scan * 0.18 + edge * 0.85 + sweep * 0.28 + grid * 0.45);
        col += vec3(1.0) * (uPunch * 0.4 + edge * 0.2);

        float alpha = clamp(0.38 + edge * 0.5 + scan * 0.08 + grid * 0.16 + uPunch * 0.2, 0.0, 0.9);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  }) as GateEnergyMaterial;
}

export interface BossWarningMaterial extends THREE.ShaderMaterial {
  uniforms: {
    uTime: { value: number };
    uProgress: { value: number };
    uColor: { value: THREE.Color };
  };
}

export function createBossWarningMaterial(): BossWarningMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uColor: { value: new THREE.Color(0xdc2626) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        float stripe = step(0.5, fract((vUv.x * 5.0 + vUv.y * 12.0 - uTime * 2.2)));
        float borderX = 1.0 - smoothstep(0.0, 0.05, min(vUv.x, 1.0 - vUv.x));
        float borderY = 1.0 - smoothstep(0.0, 0.025, min(vUv.y, 1.0 - vUv.y));
        float border = max(borderX, borderY);
        float fillMask = smoothstep(uProgress + 0.04, uProgress - 0.02, 1.0 - vUv.y);
        float pulse = 0.72 + 0.28 * sin(uTime * 16.0);

        vec3 col = mix(uColor, vec3(1.0, 0.85, 0.25), stripe * 0.35 + border * 0.45);
        float alpha = clamp((0.18 + stripe * 0.14 + fillMask * 0.34 + border * 0.55) * pulse, 0.0, 0.86);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  }) as BossWarningMaterial;
}
