import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import "pretendard/dist/web/variable/pretendardvariable.css";
import "@fontsource/nanum-myeongjo/800.css";
import "./style.css";
import App from "./App.vue";
const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: "/:view?", component: App }],
  scrollBehavior: () => ({ top: 0 }),
});
createApp(App).use(router).mount("#app");
