import '@fontsource/anton';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/work-sans';
import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import './styles/tokens.css';
import './styles/base.css';

const app = createApp(App).use(createPinia());
app.mount('#app');
