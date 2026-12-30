// 공통 글꼴과 라우터를 초기화하고 화면 이동 시 스크롤 위치를 정한다.
import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import "@fontsource/nanum-myeongjo/400.css";
import "@fontsource/nanum-myeongjo/700.css";
import "@fontsource/nanum-myeongjo/800.css";
import "./style.css";
import App from "./App.vue";

// Keep iOS Chrome's safe-area adjustment without intercepting document scroll.
const iosChrome = /\bCriOS\//.test(navigator.userAgent);
const compact = window.matchMedia("(max-width: 900px)");
if (iosChrome) document.documentElement.classList.add("ios-chrome");

const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: "/:view?", component: App }],
  scrollBehavior(to) {
    const target =
      to.hash === "#guestbook" || to.hash === "#album"
        ? document.querySelector(to.hash)
        : null;
    return target ? { el: target } : { top: 0 };
  },
});
createApp(App).use(router).mount("#app");

if (iosChrome) {
  // Retain the largest bottom inset seen in this orientation even on
  // WebKit versions without safe-area-max-inset-bottom.
  const nav = document.querySelector("header nav");
  const root = document.documentElement;
  let width = root.clientWidth;
  let inset = 0;
  if (nav) {
    new ResizeObserver(() => {
      if (width !== root.clientWidth) {
        width = root.clientWidth;
        inset = 0;
        root.style.removeProperty("--nav-floor");
      }
      const style = getComputedStyle(nav);
      if (parseFloat(style.getPropertyValue("--nav-max")) > 0) return;
      const bottom = parseFloat(style.paddingBottom);
      if (compact.matches && bottom > inset) {
        inset = bottom;
        root.style.setProperty("--nav-floor", bottom + "px");
      }
    }).observe(nav, { box: "border-box" });
  }
}
