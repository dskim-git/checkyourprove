import { defineConfig, loadEnv } from 'vite'

// 로컬 개발 서버에서 api/*.js(Vercel Functions)를 그대로 불러 주는 개발 전용 중계.
// 배포에서는 Vercel이 api/ 폴더를 함수로 만든다. 서버 비밀 값(FIREBASE_SERVICE_ACCOUNT, GOOGLE_APPLICATION_CREDENTIALS,
// ADMIN_EMAILS)은 .env.local에서 읽어 process.env에 넣는다(VITE_가 아니므로 브라우저 번들에는 들어가지 않는다).
function devApi(env) {
  return {
    name: 'checkyourprove-dev-api',
    apply: 'serve',
    configureServer(server) {
      Object.entries(env).forEach(([k, v]) => {
        if (process.env[k] === undefined) process.env[k] = v
      })
      server.middlewares.use('/api', async (req, res, next) => {
        const name = (req.url ?? '').split('?')[0].replace(/^\/+/, '')
        if (!/^[\w-]+$/.test(name)) return next()
        try {
          const mod = await server.ssrLoadModule(`/api/${name}.js`)
          await mod.default(req, res)
        } catch (error) {
          console.error(error)
          res.statusCode = 500
          res.end(JSON.stringify({ error: '개발 서버에서 함수를 실행하지 못했어요.' }))
        }
      })
    },
  }
}

// demo.html: 시연 모드(브라우저 저장만, 서버와 따로). 같은 코드를 쓰고 <html data-app-mode="demo">로 구분한다.
export default defineConfig(({ mode }) => ({
  plugins: [devApi(loadEnv(mode, process.cwd(), ''))],
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: 'index.html',
        demo: 'demo.html',
      },
      output: {
        // Firebase는 앱 코드와 따로 묶는다(2026-11-30): 앱만 바뀐 배포에서는 파일 이름이 그대로라 다시 받지 않는다.
        // 공통 부품(core) ← Firestore ← 나머지(로그인·저장소) 순서로 한쪽으로만 불러온다. 모두 firebase 모드에서만 받는다(main.js의 동적 import).
        // 묶음이 쓰는 것까지 함께 넣어야(기본값) 파일끼리 서로 불러오지 않는다. 바꾼 뒤에는 _local_archive의 chunks.mjs로 확인한다.
        codeSplitting: {
          groups: [
            { name: 'firebase-core', test: /node_modules[\\/]@firebase[\\/](app|util|component|logger|webchannel-wrapper)[\\/]|node_modules[\\/]idb[\\/]/, priority: 3 },
            { name: 'firebase-firestore', test: /node_modules[\\/]@firebase[\\/]firestore[\\/]/, priority: 2 },
            { name: 'firebase', test: /node_modules[\\/](@firebase|firebase)[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
}))
