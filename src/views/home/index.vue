<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { convertSvgTo3D, type ExtrusionOptions } from '@/utils/svgTo3d';
import { SVG_PRESETS } from '@/utils/svgPresets';

// Canvas reference
const canvasContainer = ref<HTMLDivElement | null>(null);

// Preset and UI States
const activePresetId = ref('heart');
const customSvgUploaded = ref(false);
const svgText = ref('');
const svgError = ref('');
const isDragging = ref(false);
const showCodeEditor = ref(false);
const isExporting = ref(false);
const viewportBackground = ref<'light' | 'dark'>('light');

// SVG Statistics
const stats = ref({
  paths: 0,
  shapes: 0,
  width: 0,
  height: 0
});

// Conversion and Material Options
const options = ref<ExtrusionOptions>({
  depth: 1.5,
  bevelEnabled: true,
  bevelThickness: 0.12,
  bevelSize: 0.05,
  bevelSegments: 4,
  curveSegments: 12,
  materialType: 'standard',
  colorMode: 'svg',
  customColor: '#0066cc', // Action Blue default
  metalness: 0.5,
  roughness: 0.2,
  wireframe: false,
  opacity: 1.0,
  transparent: false
});

// Helper Controls
const showGrid = ref(true);
const showAxes = ref(false);
const autoRotate = ref(false);

// Three.js instances
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
let renderer: THREE.WebGLRenderer;
let controls: OrbitControls;
let modelGroup: THREE.Group | null = null;
let gridHelper: THREE.GridHelper | null = null;
let axesHelper: THREE.AxesHelper;
let dirLight: THREE.DirectionalLight;
let ambientLight: THREE.AmbientLight;
let pointLight: THREE.PointLight;
let animationFrameId: number;
let resizeObserver: ResizeObserver | null = null;

// Initialize Preset
const selectPreset = (presetId: string) => {
  const preset = SVG_PRESETS.find(p => p.id === presetId);
  if (preset) {
    activePresetId.value = presetId;
    svgText.value = preset.svg;
    customSvgUploaded.value = false;
  }
};

// Handle File Input Upload
const handleFileUpload = (event: Event) => {
  const input = event.target as HTMLInputElement;
  if (!input.files || input.files.length === 0) return;
  
  const file = input.files[0];
  parseSvgFile(file);
  input.value = '';
};

// Handle Drag & Drop
const handleFileDrop = (event: DragEvent) => {
  isDragging.value = false;
  const files = event.dataTransfer?.files;
  if (!files || files.length === 0) return;
  
  const file = files[0];
  if (!file.name.toLowerCase().endsWith('.svg')) {
    svgError.value = 'Please drop a valid SVG file.';
    return;
  }
  parseSvgFile(file);
};

// Common file parser
const parseSvgFile = (file: File) => {
  const reader = new FileReader();
  reader.onload = (e) => {
    const text = e.target?.result as string;
    if (text.includes('<svg') || text.includes('</svg>')) {
      svgText.value = text;
      customSvgUploaded.value = true;
      activePresetId.value = '';
      svgError.value = '';
    } else {
      svgError.value = 'Invalid file format. The file is not a valid SVG.';
    }
  };
  reader.onerror = () => {
    svgError.value = 'Error reading the SVG file.';
  };
  reader.readAsText(file);
};

// 3D Model Rendering
const renderModel = () => {
  if (!scene) return;

  // Clear existing model group and dispose memory
  if (modelGroup) {
    scene.remove(modelGroup);
    modelGroup.traverse((child: THREE.Object3D) => {
      if (child instanceof THREE.Mesh) {
        if (child.geometry) child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m: THREE.Material) => m.dispose());
        } else if (child.material) {
          child.material.dispose();
        }
      }
    });
    modelGroup = null;
  }

  if (!svgText.value) return;

  try {
    const result = convertSvgTo3D(svgText.value, options.value);
    modelGroup = result.group;
    scene.add(modelGroup);

    // Update SVG stats
    stats.value.paths = result.pathsCount;
    stats.value.shapes = result.shapesCount;
    stats.value.width = Math.round(result.originalWidth);
    stats.value.height = Math.round(result.originalHeight);
    
    svgError.value = '';
  } catch (err: any) {
    console.error('ThreeJS SVG conversion error:', err);
    svgError.value = `Conversion failed: ${err.message || 'Check SVG integrity'}`;
  }
};

// Update Grid Helper dynamically on theme change
const updateGridHelper = () => {
  if (!scene) return;
  if (gridHelper) {
    scene.remove(gridHelper);
    gridHelper.dispose();
  }
  
  const isLight = viewportBackground.value === 'light';
  const gridColor = isLight ? 0xd2d2d7 : 0x334155;
  const centerColor = isLight ? 0x86868b : 0x475569;
  
  gridHelper = new THREE.GridHelper(30, 30, centerColor, gridColor);
  gridHelper.position.y = -6.5;
  gridHelper.visible = showGrid.value;
  scene.add(gridHelper);
};

// Watchers for Real-time Settings Updates
watch(options, () => {
  renderModel();
}, { deep: true });

// Debounced watcher for SVG text area changes
let debounceTimer: number | null = null;
watch(svgText, () => {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => {
    renderModel();
  }, 400);
});

// Watchers for Visual Helpers and Theme
watch(showGrid, (val) => {
  if (gridHelper) gridHelper.visible = val;
});

watch(showAxes, (val) => {
  if (axesHelper) axesHelper.visible = val;
});

watch(viewportBackground, (val) => {
  if (scene) {
    scene.background = new THREE.Color(val === 'light' ? 0xf5f5f7 : 0x1b1b1d);
    updateGridHelper();
  }
});

// Reset camera view
const resetCamera = () => {
  if (camera && controls) {
    camera.position.set(0, 0, 15);
    controls.target.set(0, 0, 0);
    controls.update();
  }
};

// GLTF Export Engine
const exportToGLTF = () => {
  if (!modelGroup || modelGroup.children.length === 0) {
    alert('No 3D models available to export!');
    return;
  }

  isExporting.value = true;
  const exporter = new GLTFExporter();

  exporter.parse(
    modelGroup,
    (gltf: any) => {
      const output = JSON.stringify(gltf, null, 2);
      const blob = new Blob([output], { type: 'application/json' });
      
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${activePresetId.value || 'vecto3d'}_model.gltf`;
      link.click();
      
      URL.revokeObjectURL(link.href);
      isExporting.value = false;
    },
    (err: any) => {
      console.error('GLTF Export failed:', err);
      alert('Error exporting model: ' + err);
      isExporting.value = false;
    },
    { binary: false }
  );
};

// Initialize Three.js WebGL Scene
const initThree = () => {
  if (!canvasContainer.value) return;

  const width = canvasContainer.value.clientWidth;
  const height = canvasContainer.value.clientHeight;

  // Scene setup
  scene = new THREE.Scene();
  scene.background = new THREE.Color(viewportBackground.value === 'light' ? 0xf5f5f7 : 0x1b1b1d);

  // Camera setup
  camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
  camera.position.set(0, 0, 15);

  // Renderer setup
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvasContainer.value.appendChild(renderer.domElement);

  // Controls setup
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.maxDistance = 60;
  controls.minDistance = 3;

  // Studio Lighting setup
  ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
  scene.add(ambientLight);

  // Key light (soft shadows)
  dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
  dirLight.position.set(10, 15, 10);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  dirLight.shadow.bias = -0.0005;
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 30;
  scene.add(dirLight);

  // Fill Light / Backlight for specular highlights
  pointLight = new THREE.PointLight(0xffffff, 0.8, 40);
  pointLight.position.set(-10, 5, 8);
  scene.add(pointLight);

  // Grid Helper setup
  updateGridHelper();

  // Axes Helper setup
  axesHelper = new THREE.AxesHelper(6);
  axesHelper.visible = showAxes.value;
  scene.add(axesHelper);

  // Auto-resize handler
  resizeObserver = new ResizeObserver((entries) => {
    if (!entries || entries.length === 0) return;
    const entry = entries[0];
    const w = entry.contentRect.width;
    const h = entry.contentRect.height;
    if (camera && renderer) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
  });
  resizeObserver.observe(canvasContainer.value);

  // Animation Loop
  const animate = () => {
    animationFrameId = requestAnimationFrame(animate);
    
    if (controls) controls.update();
    
    if (autoRotate.value && modelGroup) {
      modelGroup.rotation.y += 0.003;
    }
    
    if (renderer && scene && camera) {
      renderer.render(scene, camera);
    }
  };
  animate();

  // Draw the initial model
  renderModel();
};

onMounted(() => {
  selectPreset('heart');
  initThree();
});

onBeforeUnmount(() => {
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  
  if (resizeObserver && canvasContainer.value) {
    resizeObserver.unobserve(canvasContainer.value);
    resizeObserver.disconnect();
  }

  if (controls) controls.dispose();
  
  if (renderer) {
    renderer.dispose();
    if (renderer.domElement && canvasContainer.value && canvasContainer.value.contains(renderer.domElement)) {
      canvasContainer.value.removeChild(renderer.domElement);
    }
  }

  if (modelGroup) {
    modelGroup.traverse((child: THREE.Object3D) => {
      if (child instanceof THREE.Mesh) {
        if (child.geometry) child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m: THREE.Material) => m.dispose());
        } else if (child.material) {
          child.material.dispose();
        }
      }
    });
  }
});
</script>

<template>
  <div class="h-screen w-screen overflow-hidden flex flex-col bg-[#ffffff] text-apple-ink font-sans">
    
    <!-- Top global nav -->
    <nav class="w-full h-11 bg-apple-black text-white flex items-center justify-between px-8 text-[12px] font-medium border-b border-zinc-900 select-none z-30 shrink-0">
      <div class="flex items-center gap-2">
        <!-- Apple-like Vecto3D vector glyph -->
        <svg class="w-4 h-4 text-white" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
          <path d="M18.71 19.5C17.88 20.74 17 21.95 15.66 21.97C14.32 22 13.89 21.18 12.37 21.18C10.84 21.18 10.37 21.95 9.1 22C7.79 22.05 6.8 20.68 5.96 19.47C4.25 17 2.94 12.45 4.7 9.39C5.57 7.87 7.13 6.91 8.82 6.88C10.1 6.86 11.32 7.75 12.11 7.75C12.89 7.75 14.37 6.68 15.92 6.84C16.57 6.87 18.39 7.1 19.56 8.82C19.47 8.88 17.39 10.1 17.41 12.63C17.44 15.65 20.06 16.66 20.1 16.67C20.08 16.74 19.67 18.11 18.71 19.5ZM15.97 4.17C16.63 3.37 17.07 2.28 16.95 1C16 1.04 14.9 1.6 14.25 2.38C13.68 3.04 13.19 4.14 13.34 5.39C14.39 5.47 15.4 4.88 15.97 4.17Z" />
        </svg>
        <span class="font-bold tracking-tight">Vecto3D</span>
      </div>
      <div class="hidden md:flex items-center gap-8 text-[#86868b]">
        <span class="hover:text-white transition-colors cursor-pointer">Store</span>
        <span class="text-white font-medium cursor-pointer">Extruder Studio</span>
        <span class="hover:text-white transition-colors cursor-pointer">Gallery</span>
        <span class="hover:text-white transition-colors cursor-pointer">Support</span>
      </div>
      <div class="flex items-center gap-4 text-[#86868b]">
        <svg class="w-4 h-4 hover:text-white transition-colors cursor-pointer" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 10.5V6a3.75 3.75 0 1 0-7.5 0v4.5m11.356-1.993 1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 0 1-1.12-1.243l1.264-12A1.125 1.125 0 0 1 5.513 7.5h12.974c.576 0 1.059.435 1.119 1.007ZM8.625 10.5h6.75M8.625 12.75h6.75" />
        </svg>
      </div>
    </nav>

    <!-- Sub Navigation (Frosted overlay layout) -->
    <header class="w-full h-13 bg-white/80 backdrop-blur-xl border-b border-[#e0e0e0] flex items-center justify-between px-8 sticky top-0 z-20 select-none shrink-0">
      <div>
        <h2 class="text-lg font-semibold tracking-tight text-[#1d1d1f] font-apple-display">
          Vecto3D Extruder
        </h2>
      </div>
      <div class="flex items-center gap-6">
        <div class="hidden sm:flex items-center gap-4 text-[11px] text-[#86868b] border-r border-[#e0e0e0] pr-6 font-mono">
          <span>Paths: <strong class="text-[#1d1d1f]">{{ stats.paths }}</strong></span>
          <span>Shapes: <strong class="text-[#1d1d1f]">{{ stats.shapes }}</strong></span>
          <span>Size: <strong class="text-[#1d1d1f]">{{ stats.width }}×{{ stats.height }}px</strong></span>
        </div>
        
        <button 
          @click="exportToGLTF"
          :disabled="isExporting"
          class="bg-apple-blue hover:bg-apple-blue-focus active:scale-95 text-white text-[12px] font-medium px-4 py-1.5 rounded-full transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
        >
          <svg v-if="isExporting" class="animate-spin h-3 w-3 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
          <span>{{ isExporting ? 'Exporting...' : 'Export GLTF' }}</span>
        </button>
      </div>
    </header>

    <!-- Main Workspace: Split Panel -->
    <main class="flex-1 w-full overflow-hidden flex flex-col md:flex-row bg-apple-parchment">
      
      <!-- Left Side: Interactive 3D Product Gallery (65% width) -->
      <div 
        @dragover.prevent="isDragging = true"
        @dragleave.prevent="isDragging = false"
        @drop.prevent="handleFileDrop"
        class="flex-1 h-full relative overflow-hidden transition-all duration-300"
      >
        <!-- Canvas Container -->
        <div ref="canvasContainer" class="w-full h-full relative"></div>

        <!-- Drag & Drop overlay -->
        <div 
          v-show="isDragging" 
          class="absolute inset-0 bg-[#0066cc]/10 border-2 border-dashed border-[#0066cc] flex flex-col items-center justify-center gap-2 backdrop-blur-xs z-10 pointer-events-none transition-all duration-300"
        >
          <p class="text-sm font-semibold text-apple-blue font-apple-display">Drop SVG File here</p>
          <p class="text-[11px] text-[#86868b]">Release to instantly convert to 3D</p>
        </div>

        <!-- Error Toast (Floating bottom left) -->
        <div 
          v-show="svgError" 
          class="absolute bottom-6 left-6 bg-[#1d1d1f] text-white border border-red-950 rounded-xl p-4 max-w-sm shadow-xl z-20 flex gap-3 text-xs"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="w-5 h-5 text-red-500 shrink-0">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
          </svg>
          <div>
            <div class="font-bold text-red-400">Processing Error</div>
            <div class="mt-1 opacity-90 break-words">{{ svgError }}</div>
          </div>
        </div>

        <!-- Interactive HUD overlay -->
        <div class="absolute bottom-6 left-1/2 -translate-x-1/2 bg-white/75 backdrop-blur-md border border-[#e0e0e0] rounded-full px-5 py-2 shadow-xs z-10 text-[11px] text-[#86868b] pointer-events-none text-center select-none whitespace-nowrap">
          🖱️ <strong class="text-[#1d1d1f]">Left Drag</strong> to rotate | <strong class="text-[#1d1d1f]">Right Drag</strong> to pan | <strong class="text-[#1d1d1f]">Scroll</strong> to zoom
        </div>
      </div>

      <!-- Right Side: Configurator Panel (35% width) -->
      <div class="w-full md:w-[35%] h-full overflow-y-auto bg-white border-l border-[#e0e0e0] p-8 flex flex-col gap-8 select-none shrink-0">
        
        <!-- Configurator Header -->
        <div>
          <h3 class="text-[11px] font-semibold uppercase tracking-wider text-[#86868b] font-apple-display">Vecto3D Studio</h3>
          <h2 class="text-2xl font-semibold tracking-tight text-[#1d1d1f] mt-1 font-apple-display">Model Options</h2>
        </div>

        <!-- Section 1: Presets -->
        <div class="flex flex-col gap-3">
          <h4 class="text-[11px] font-semibold text-[#86868b] uppercase tracking-wider">1. Choose a Preset Shape</h4>
          <div class="grid grid-cols-1 gap-2">
            <button 
              v-for="p in SVG_PRESETS" 
              :key="p.id"
              @click="selectPreset(p.id)"
              class="w-full p-4 rounded-xl border text-left transition-all duration-200 cursor-pointer flex justify-between items-center group"
              :class="[
                activePresetId === p.id && !customSvgUploaded
                  ? 'border-apple-blue bg-apple-parchment/40' 
                  : 'border-[#e0e0e0] hover:border-[#86868b] bg-white'
              ]"
            >
              <div>
                <div class="text-xs font-semibold text-[#1d1d1f]" :class="{ 'text-apple-blue': activePresetId === p.id && !customSvgUploaded }">
                  {{ p.name }}
                </div>
                <div class="text-[10px] text-[#86868b] mt-1 leading-relaxed">
                  {{ p.description }}
                </div>
              </div>
              <div class="w-4 h-4 rounded-full border flex items-center justify-center shrink-0"
                   :class="[
                     activePresetId === p.id && !customSvgUploaded
                       ? 'border-apple-blue bg-apple-blue text-white'
                       : 'border-[#e0e0e0]'
                   ]"
              >
                <div v-show="activePresetId === p.id && !customSvgUploaded" class="w-1.5 h-1.5 rounded-full bg-white"></div>
              </div>
            </button>
          </div>
        </div>

        <!-- Section 2: Custom SVG Input -->
        <div class="flex flex-col gap-3">
          <h4 class="text-[11px] font-semibold text-[#86868b] uppercase tracking-wider">2. Or Upload Custom SVG</h4>
          <div 
            class="relative border border-dashed rounded-xl p-5 transition-all duration-200 text-center flex flex-col items-center justify-center group bg-apple-pearl"
            :class="[
              customSvgUploaded 
                ? 'border-apple-blue bg-apple-parchment/10' 
                : 'border-[#e0e0e0] hover:border-[#86868b]'
            ]"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="w-6 h-6 text-[#86868b] mb-1 group-hover:text-apple-blue transition-colors">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z" />
            </svg>
            <div class="text-xs font-semibold text-[#1d1d1f]">
              {{ customSvgUploaded ? 'Custom Vector Loaded' : 'Drag & Drop SVG file here' }}
            </div>
            <div class="text-[10px] text-[#86868b] mt-1">Or click to select file</div>
            <input 
              type="file" 
              accept=".svg" 
              @change="handleFileUpload" 
              class="absolute inset-0 opacity-0 cursor-pointer w-full h-full" 
            />
          </div>

          <!-- XML editor collapsible -->
          <div class="mt-1">
            <button 
              @click="showCodeEditor = !showCodeEditor"
              class="flex items-center justify-between w-full px-1 py-1 text-xs text-[#86868b] hover:text-[#1d1d1f] transition-colors"
            >
              <span class="font-medium">📄 Paste Raw SVG Code</span>
              <span class="text-[10px]">{{ showCodeEditor ? '▼' : '▶' }}</span>
            </button>
            
            <div v-show="showCodeEditor" class="mt-2 transition-all">
              <textarea
                v-model="svgText"
                rows="5"
                class="w-full text-[10px] p-3 bg-apple-parchment border border-[#e0e0e0] rounded-xl text-[#1d1d1f] font-mono focus:border-apple-blue focus:outline-none resize-y"
                placeholder="<svg ...> ... </svg>"
              ></textarea>
            </div>
          </div>
        </div>

        <hr class="border-[#f0f0f0]" />

        <!-- Section 3: Extrusion Settings -->
        <div class="flex flex-col gap-5">
          <h4 class="text-[11px] font-semibold text-[#86868b] uppercase tracking-wider">3. Extrusion & Shape</h4>
          
          <!-- Depth -->
          <div class="flex flex-col gap-2">
            <div class="flex justify-between text-xs text-[#1d1d1f]">
              <span>Extrusion Depth (厚度)</span>
              <span class="font-mono font-medium">{{ options.depth.toFixed(1) }}</span>
            </div>
            <input 
              type="range" 
              v-model.number="options.depth" 
              min="0.1" 
              max="8.0" 
              step="0.1"
              class="w-full h-1 bg-[#e0e0e0] rounded-lg appearance-none cursor-pointer accent-apple-blue"
            />
          </div>

          <!-- Bevel Toggle (Apple switch) -->
          <div class="flex items-center justify-between">
            <span class="text-xs text-[#1d1d1f]">Bevel Edges (倒角)</span>
            <button 
              @click="options.bevelEnabled = !options.bevelEnabled"
              class="w-11 h-6 rounded-full p-0.5 transition-colors duration-200 focus:outline-none cursor-pointer"
              :class="options.bevelEnabled ? 'bg-apple-blue' : 'bg-[#d2d2d7]'"
            >
              <div 
                class="w-5 h-5 rounded-full bg-white transition-transform duration-200 shadow-sm"
                :class="options.bevelEnabled ? 'translate-x-5' : 'translate-x-0'"
              ></div>
            </button>
          </div>

          <!-- Bevel child sliders -->
          <div v-show="options.bevelEnabled" class="flex flex-col gap-4 pl-4 border-l-2 border-[#f0f0f0] transition-all">
            <!-- Bevel Size -->
            <div class="flex flex-col gap-2">
              <div class="flex justify-between text-xs text-[#86868b]">
                <span>Bevel Size (宽度)</span>
                <span class="font-mono text-[#1d1d1f]">{{ options.bevelSize.toFixed(2) }}</span>
              </div>
              <input 
                type="range" 
                v-model.number="options.bevelSize" 
                min="0.01" 
                max="0.4" 
                step="0.01"
                class="w-full h-1 bg-[#e0e0e0] rounded-lg appearance-none cursor-pointer accent-apple-blue"
              />
            </div>

            <!-- Bevel Thickness -->
            <div class="flex flex-col gap-2">
              <div class="flex justify-between text-xs text-[#86868b]">
                <span>Bevel Thickness (深度)</span>
                <span class="font-mono text-[#1d1d1f]">{{ options.bevelThickness.toFixed(2) }}</span>
              </div>
              <input 
                type="range" 
                v-model.number="options.bevelThickness" 
                min="0.01" 
                max="0.4" 
                step="0.01"
                class="w-full h-1 bg-[#e0e0e0] rounded-lg appearance-none cursor-pointer accent-apple-blue"
              />
            </div>

            <!-- Bevel Segments -->
            <div class="flex flex-col gap-2">
              <div class="flex justify-between text-xs text-[#86868b]">
                <span>Bevel Smoothness</span>
                <span class="font-mono text-[#1d1d1f]">{{ options.bevelSegments }}</span>
              </div>
              <input 
                type="range" 
                v-model.number="options.bevelSegments" 
                min="1" 
                max="8" 
                step="1"
                class="w-full h-1 bg-[#e0e0e0] rounded-lg appearance-none cursor-pointer accent-apple-blue"
              />
            </div>
          </div>

          <!-- Curve Precision -->
          <div class="flex flex-col gap-2">
            <div class="flex justify-between text-xs text-[#1d1d1f]">
              <span>Curve Resolution (曲线精度)</span>
              <span class="font-mono font-medium">{{ options.curveSegments }}</span>
            </div>
            <input 
              type="range" 
              v-model.number="options.curveSegments" 
              min="4" 
              max="32" 
              step="1"
              class="w-full h-1 bg-[#e0e0e0] rounded-lg appearance-none cursor-pointer accent-apple-blue"
            />
          </div>
        </div>

        <hr class="border-[#f0f0f0]" />

        <!-- Section 4: Shading & Materials -->
        <div class="flex flex-col gap-5">
          <h4 class="text-[11px] font-semibold text-[#86868b] uppercase tracking-wider">4. Shading & Materials</h4>

          <!-- Material Type -->
          <div class="flex flex-col gap-2">
            <span class="text-xs text-[#1d1d1f]">Material Shader</span>
            <select 
              v-model="options.materialType" 
              class="w-full text-xs bg-apple-pearl border border-[#e0e0e0] rounded-lg p-2.5 text-[#1d1d1f] outline-none focus:border-apple-blue"
            >
              <option value="standard">Standard PBR Material</option>
              <option value="phong">Phong (Specular Highlights)</option>
              <option value="normal">Normal Visualizer (Rainbow)</option>
              <option value="wireframe">Wireframe Mesh</option>
            </select>
          </div>

          <div v-show="options.materialType !== 'normal'" class="flex flex-col gap-5">
            <!-- Color Mode -->
            <div class="flex flex-col gap-2">
              <span class="text-xs text-[#1d1d1f]">Color Mode</span>
              <div class="grid grid-cols-2 gap-2 bg-[#f5f5f7] p-1 rounded-lg">
                <button 
                  @click="options.colorMode = 'svg'"
                  class="px-2 py-1.5 text-[11px] rounded-md text-center transition-all cursor-pointer"
                  :class="options.colorMode === 'svg' ? 'bg-white text-apple-blue font-semibold shadow-xs' : 'text-[#86868b] hover:text-[#1d1d1f]'"
                >
                  SVG Fill
                </button>
                <button 
                  @click="options.colorMode = 'custom'"
                  class="px-2 py-1.5 text-[11px] rounded-md text-center transition-all cursor-pointer"
                  :class="options.colorMode === 'custom' ? 'bg-white text-apple-blue font-semibold shadow-xs' : 'text-[#86868b] hover:text-[#1d1d1f]'"
                >
                  Custom Solid
                </button>
              </div>
            </div>

            <!-- Custom Color Picker -->
            <div v-show="options.colorMode === 'custom'" class="flex items-center gap-3">
              <input 
                type="color" 
                v-model="options.customColor" 
                class="w-9 h-9 rounded-lg border border-[#e0e0e0] cursor-pointer bg-transparent"
              />
              <input 
                type="text" 
                v-model="options.customColor" 
                class="w-full text-xs font-mono bg-apple-pearl border border-[#e0e0e0] rounded-lg p-2.5 text-[#1d1d1f] uppercase focus:border-apple-blue focus:outline-none"
              />
            </div>

            <!-- Metalness -->
            <div v-show="options.materialType === 'standard'" class="flex flex-col gap-2">
              <div class="flex justify-between text-xs text-[#86868b]">
                <span>Metallic Strength</span>
                <span class="font-mono text-[#1d1d1f]">{{ options.metalness.toFixed(2) }}</span>
              </div>
              <input 
                type="range" 
                v-model.number="options.metalness" 
                min="0" 
                max="1" 
                step="0.05"
                class="w-full h-1 bg-[#e0e0e0] rounded-lg appearance-none cursor-pointer accent-apple-blue"
              />
            </div>

            <!-- Roughness -->
            <div v-show="options.materialType === 'standard'" class="flex flex-col gap-2">
              <div class="flex justify-between text-xs text-[#86868b]">
                <span>Roughness</span>
                <span class="font-mono text-[#1d1d1f]">{{ options.roughness.toFixed(2) }}</span>
              </div>
              <input 
                type="range" 
                v-model.number="options.roughness" 
                min="0" 
                max="1" 
                step="0.05"
                class="w-full h-1 bg-[#e0e0e0] rounded-lg appearance-none cursor-pointer accent-apple-blue"
              />
            </div>

            <!-- Opacity -->
            <div class="flex flex-col gap-2">
              <div class="flex justify-between text-xs text-[#86868b]">
                <span>Material Opacity</span>
                <span class="font-mono text-[#1d1d1f]">{{ Math.round(options.opacity * 100) }}%</span>
              </div>
              <input 
                type="range" 
                v-model.number="options.opacity" 
                min="0.1" 
                max="1.0" 
                step="0.05"
                class="w-full h-1 bg-[#e0e0e0] rounded-lg appearance-none cursor-pointer accent-apple-blue"
              />
            </div>
          </div>

          <!-- Wireframe Checkbox -->
          <div class="flex items-center gap-2.5">
            <input 
              type="checkbox" 
              id="wireframeCheckbox" 
              v-model="options.wireframe"
              class="w-4 h-4 rounded text-apple-blue focus:ring-0 bg-white border-[#e0e0e0] cursor-pointer"
            />
            <label for="wireframeCheckbox" class="text-xs text-[#1d1d1f] cursor-pointer">Wireframe Overlay</label>
          </div>
        </div>

        <hr class="border-[#f0f0f0]" />

        <!-- Section 5: Environment Helpers -->
        <div class="flex flex-col gap-5">
          <h4 class="text-[11px] font-semibold text-[#86868b] uppercase tracking-wider">5. Studio Environment</h4>
          
          <!-- Studio Backdrop Theme -->
          <div class="flex flex-col gap-2">
            <span class="text-xs text-[#1d1d1f]">Studio Backdrop Theme</span>
            <div class="grid grid-cols-2 gap-2 bg-[#f5f5f7] p-1 rounded-lg">
              <button 
                @click="viewportBackground = 'light'"
                class="px-2 py-1.5 text-[11px] rounded-md text-center transition-all cursor-pointer"
                :class="viewportBackground === 'light' ? 'bg-white text-apple-blue font-semibold shadow-xs' : 'text-[#86868b] hover:text-[#1d1d1f]'"
              >
                Studio Light
              </button>
              <button 
                @click="viewportBackground = 'dark'"
                class="px-2 py-1.5 text-[11px] rounded-md text-center transition-all cursor-pointer"
                :class="viewportBackground === 'dark' ? 'bg-white text-apple-blue font-semibold shadow-xs' : 'text-[#86868b] hover:text-[#1d1d1f]'"
              >
                Studio Dark
              </button>
            </div>
          </div>

          <!-- Grid & Axes helpers -->
          <div class="grid grid-cols-2 gap-4">
            <div class="flex items-center gap-2">
              <input type="checkbox" id="gridCheckbox" v-model="showGrid" class="w-4 h-4 rounded text-apple-blue focus:ring-0 bg-white border-[#e0e0e0] cursor-pointer" />
              <label for="gridCheckbox" class="text-xs text-[#1d1d1f] cursor-pointer">Grid Helper</label>
            </div>
            <div class="flex items-center gap-2">
              <input type="checkbox" id="axesCheckbox" v-model="showAxes" class="w-4 h-4 rounded text-apple-blue focus:ring-0 bg-white border-[#e0e0e0] cursor-pointer" />
              <label for="axesCheckbox" class="text-xs text-[#1d1d1f] cursor-pointer">Axes Helper</label>
            </div>
          </div>

          <!-- Auto rotate -->
          <div class="flex items-center gap-2">
            <input type="checkbox" id="rotateCheckbox" v-model="autoRotate" class="w-4 h-4 rounded text-apple-blue focus:ring-0 bg-white border-[#e0e0e0] cursor-pointer" />
            <label for="rotateCheckbox" class="text-xs text-[#1d1d1f] cursor-pointer">Auto-rotate Exhibit</label>
          </div>

          <!-- Reset Camera Button (Pearl Capsule style) -->
          <button 
            @click="resetCamera"
            class="w-full py-2 px-4 rounded-xl text-xs font-semibold text-[#1d1d1f] bg-apple-pearl border border-[#e0e0e0] hover:bg-[#f5f5f7]/50 transition-colors cursor-pointer text-center"
          >
            Reset Camera Angle
          </button>
        </div>

      </div>
    </main>
  </div>
</template>

<style scoped>
/* Slider custom focus styles */
input[type="range"]::-webkit-slider-thumb {
  transition: transform 0.1s ease;
}
input[type="range"]:active::-webkit-slider-thumb {
  transform: scale(1.2);
}
</style>
