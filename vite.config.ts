import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages のサブパスURL (https://<user>.github.io/<repo>/) でも
  // 相対パスでJS/CSSが正しく読み込まれるようにする
  base: './',
});
