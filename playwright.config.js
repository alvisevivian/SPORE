import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'tests',
  testMatch:'*.spec.js',
  workers:1,
  timeout:50000,
  use:{
    baseURL:process.env.SPORE_TEST_URL||'http://localhost:4173/SPORE/',
    viewport:{width:1440,height:1000},
    trace:'retain-on-failure',
    launchOptions:{executablePath:process.env.SPORE_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']},
  },
  webServer:process.env.SPORE_TEST_URL?undefined:[
    {command:'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173',url:'http://127.0.0.1:4173/SPORE/'},
    {command:'python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000',url:'http://127.0.0.1:8000/api/health'},
  ],
});
