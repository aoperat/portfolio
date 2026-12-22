#!/usr/bin/env node
/* 지원용 전용 주소 만들기.

   node tools/for/new.mjs <이름> "<회사명>" ["<직무(한글)>"] ["<직무(영문)>"] [--secret]

   예) node tools/for/new.mjs acme "Acme" "백엔드 개발자 지원" "Application for Backend Engineer"
       → for/acme/index.html 이 생기고, 주소는 …/portfolio/for/acme/

   --secret 을 붙이면 이름 뒤에 무작위 글자가 붙는다(acme-k3x9). 회사 이름만으로 주소를 짐작할 수 없게 하고 싶을 때 쓴다.
   만든 뒤 for/<이름>/index.html 의 "고쳐 쓰는 부분"과 PICKS 를 손보고, 커밋한 다음 서버를 갱신한다. */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const args = process.argv.slice(2);
const secret = args.includes('--secret');
const [name, company, roleKo = '', roleEn = ''] = args.filter(a => a !== '--secret');

const fail = msg => { console.error(msg); process.exit(1); };
if (!name || !company) fail('사용법: node tools/for/new.mjs <이름> "<회사명>" ["<직무(한글)>"] ["<직무(영문)>"] [--secret]');
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) fail(`이름은 영문 소문자, 숫자, 하이픈(-)만 쓸 수 있어요: ${name}`);

const abc = 'abcdefghjkmnpqrstuvwxyz23456789';      // 헷갈리는 글자(0, o, 1, l, i)는 뺐다
const slug = secret ? `${name}-${Array.from({ length: 4 }, () => abc[randomInt(abc.length)]).join('')}` : name;
const dir = join(root, 'for', slug);
if (existsSync(dir)) fail(`이미 있는 주소예요: for/${slug}/`);

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fill = { SLUG: slug, COMPANY: esc(company), COMPANY_UPPER: esc(company.toUpperCase()), ROLE_KO: esc(roleKo), ROLE_EN: esc(roleEn || roleKo) };
const html = readFileSync(join(here, 'template.html'), 'utf8').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in fill ? fill[k] : m));

mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'index.html'), html);
console.log(`만들었어요: for/${slug}/index.html
  이 PC 에서 보기 : http://localhost:8130/portfolio/for/${slug}/   (docker compose up -d --build 한 뒤)
  공개 주소       : https://dolparo.com/portfolio/for/${slug}/
  통계에서는      : /portfolio/for/${slug}/ 줄과, 유입 경로의 "${slug}" 로 구분돼요.`);
