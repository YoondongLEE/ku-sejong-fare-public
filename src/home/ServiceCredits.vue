<!-- 전체 마감 화면에 제작자 연락처와 외부 자료의 권리 안내를 표시한다. -->
<template>
  <div class="service-credits">
    <p>서비스 기획·제작 <span>|</span> 빅데이터전공 19학번 이윤동</p>
    <a href="mailto:lydok@naver.com">lydok@naver.com</a>
    <p lang="en">© 2026 YOONDONG LEE</p>
    <p>
      학교 로고, 이용자 게시물 및 외부 제공 자료의 권리는 각 권리자에게
      있습니다.
    </p>
  </div>
</template>

<style scoped>
.service-credits {
  font-family: "Assembly Credit", sans-serif;
  font-weight: 400;
  max-width: 620px;
  margin: 18px auto 0;
  padding-top: 18px;
  border-top: 1px solid #ded5c9;
}
.service-credits p {
  color: #645c56;
  text-wrap: balance;
}
.service-credits p:first-child {
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}
.service-credits span {
  margin-inline: 4px;
  color: #a79a8a;
}
.service-credits a {
  padding: 4px 6px;
  color: #645c56;
  letter-spacing: 0;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.service-credits p[lang="en"] {
  margin: 3px 0 9px;
  letter-spacing: 0.055em;
}
</style>
