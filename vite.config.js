import {defineConfig} from 'vite';

export default defineConfig({
  // Hosted builds live under /<slug>/_releases/<id>/ on VibeHub, so every asset
  // reference has to stay relative to the release directory instead of the origin root.
  base: './',
  build: {
    rollupOptions: {
      output: { manualChunks: { three: ['three'], effects: ['three/addons/postprocessing/EffectComposer.js','three/addons/postprocessing/RenderPass.js','three/addons/postprocessing/UnrealBloomPass.js','three/addons/postprocessing/ShaderPass.js','three/addons/postprocessing/OutputPass.js'] } }
    }
  }
});
