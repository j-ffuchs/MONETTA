import {defineConfig} from 'vite';
export default defineConfig({server:{host:'localhost',port:5174,strictPort:true,proxy:{'/api':'http://127.0.0.1:5100'}}});
