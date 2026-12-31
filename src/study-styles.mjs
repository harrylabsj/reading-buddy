export const studyStyles = /* CSS */ `
:root {
  --paper: #f7f4eb;
  --card: #fffdf8;
  --ink: #342e26;
  --muted: #716659;
  --amber: #8a5028;
  --line: #e6dece;
  --pine: #24564c;
  --tint: #e5eee6;
  --mark: #00856b;
  --serif: Georgia, 'Songti SC', STSong, serif;
}
body {
  font-size: 15px;
  line-height: 1.68;
  overflow-wrap: anywhere;
}
main {
  margin: auto;
  align-self: start;
  margin-block: 0;
  padding: 26px 36px 44px;
}
button,
a {
  touch-action: manipulation;
  overflow-wrap: anywhere;
}
button:focus-visible,
a:focus-visible,
input:focus-visible,
select:focus-visible {
  outline: 3px solid var(--mark);
  outline-offset: 2px;
}
input,
select,
textarea,
.search {
  color: var(--ink);
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 10px;
  max-width: 100%;
  min-width: 0;
  font: inherit;
  padding: 7px 11px;
  font-size: 14px;
}
.search {
  padding: 0 12px;
}
input::placeholder {
  color: var(--muted);
}
[hidden] {
  display: none !important;
}
h1,
.intro h1,
h2,
.brand,
.book-name,
.spine strong,
.quotation,
blockquote {
  font-family: var(--serif);
  color: var(--ink);
}
h1,
.intro h1 {
  font-size: 30px;
  line-height: 1.45;
}
h2 {
  font-size: 21px;
  line-height: 1.65;
}
h2:not(:first-child) {
  margin-top: 16px;
}
summary {
  cursor: pointer;
  color: var(--pine);
  font-size: 13px;
  padding: 6px 0;
}
.hint,
.intro p,
.muted,
.book-card p.hint,
small,
.count-caption,
footer,
.side .foot {
  font-size: 13px;
  color: var(--muted);
  line-height: 1.8;
  letter-spacing: 0.02em;
}
.hint {
  margin: 6px 0;
}
.brand {
  font-size: 23px;
  letter-spacing: 0.06em;
}
.brand:before {
  content: '';
  display: inline-block;
  width: 15px;
  height: 23px;
  background: var(--pine);
  clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 76%, 0 100%);
  margin-right: 10px;
  vertical-align: middle;
}
.brand small {
  margin-left: 26px;
}
.side nav button b,
.desk button {
  display: none;
}
.side nav button.active,
.desk button.active {
  background: var(--tint);
  color: var(--pine);
  font-weight: 600;
}
.side nav button {
  padding: 12px 17px;
  color: var(--muted);
}
.side nav button:after {
  content: attr(data-count);
}
.desk,
.between,
.tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.desk {
  margin-bottom: 18px;
  color: var(--muted);
  font-size: 13px;
}
.desk input {
  width: 300px;
}
.tools {
  justify-content: flex-start;
  margin: 10px 0;
}
.sheet,
.panel,
.entry {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 20px 24px;
  margin: 14px 0;
  min-width: 0;
}
.entry.compact {
  background: none;
  border-width: 0 0 1px;
  border-radius: 0;
  padding: 10px 0;
  margin: 0;
}
.entry p,
.idea {
  white-space: pre-wrap;
}
.entry .idea,
.idea {
  font-size: 16px;
  font-weight: 500;
  line-height: 1.85;
  margin: 9px 0;
  color: var(--pine);
}
.entry .quotation {
  padding: 6px 0 6px 14px;
  border-left: 3px solid var(--line);
  font-size: 16px;
}
.pill,
.event,
.book-link,
.choice {
  font-size: 14px;
  line-height: 1.6;
  color: var(--pine);
  text-decoration: none;
}
.pill {
  display: inline-block;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 30px;
  padding: 6px 14px;
  max-width: 100%;
  margin: 2px 0;
}
.pill:hover,
.event:hover,
.spine:hover {
  background: var(--tint);
}
.primary,
.primary:hover,
.tabs button.active {
  background: var(--pine);
  color: var(--card);
  border-color: var(--pine);
}
button:disabled {
  cursor: default;
}
.book-link,
.event,
.choice {
  display: block;
  text-align: left;
  padding: 9px 0;
}
.event,
.choice {
  width: 100%;
  border-bottom: 1px solid var(--line);
  white-space: normal;
}
.book-link:hover,
.book-name:hover {
  text-decoration: underline;
}
.choice input {
  margin-right: 12px;
}
.poster {
  width: min(100%, 450px);
  display: block;
  margin: 18px auto;
  border-radius: 8px;
}
.overview,
.split,
.metrics,
.compare {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 16px;
  align-items: stretch;
}
.overview {
  padding: 19px 28px;
  align-items: center;
}
.overview h1 {
  font-size: 26px;
  color: var(--amber);
}
.overview .figure {
  font-size: clamp(36px, 4vw, 55px);
  line-height: 1.22;
}
.metrics {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.metrics strong {
  display: block;
  font: 600 23px/1.5 var(--serif);
  font-variant-numeric: tabular-nums;
}
.feature {
  background: linear-gradient(113deg, #f0e5ce, #faf3e6);
  border-color: #e7d9bf;
  padding: 18px 28px;
}
.feature .tools {
  margin: 3px 0;
}
.feature h2 {
  font: 600 14px/1.6 var(--serif);
  color: var(--amber);
  letter-spacing: 0.06em;
}
.feature blockquote {
  font-size: clamp(21px, 2vw, 29px);
  margin: 12px 0;
  max-height: 8em;
  overflow: auto;
  line-height: 1.7;
}
.feature .idea {
  max-height: 7em;
  overflow: auto;
}
.feature > .tools {
  margin-top: 16px;
  gap: 18px;
}
.dialogue textarea {
  display: block;
  width: 100%;
  line-height: 1.8;
  margin: 8px 0;
  resize: vertical;
}
.dialogue textarea:focus-visible {
  outline: 2px solid var(--mark);
}
.feature .hint {
  margin-bottom: 10px;
}
.split {
  margin: 14px 0;
}
.split > .sheet,
.compare > .sheet {
  margin: 0;
}
.compare {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
}
.compare .sheet {
  background: var(--paper);
}
.spine {
  display: flex;
  align-items: center;
  padding: 10px 0;
  gap: 15px;
  text-align: left;
  width: 100%;
  border-bottom: 1px solid var(--line);
}
.spine strong {
  font-size: 17px;
}
.spine small,
.spine progress {
  display: block;
}
.spine .cover,
.spine .jacket {
  max-width: 44px;
  flex: 0 0 44px;
  font-size: 8px;
  padding: 4px;
  letter-spacing: 0;
}
.spine > span:last-child {
  min-width: 0;
  flex: 1;
}
.spine strong,
.book-name {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.book-name {
  width: 100%;
  font-weight: 600;
  margin: 10px 0 0;
  line-height: 1.65;
}
.book-card {
  padding: 16px 8px;
  border-radius: 14px;
  min-width: 0;
}
.book-grid {
  gap: 14px;
}
.book-grid h2 {
  grid-column: 1/-1;
}
#shelf-options {
  gap: 16px;
  align-items: flex-start;
}
#shelf-options details {
  flex: 1;
  min-width: 130px;
}
#shelf-options summary {
  padding: 9px 0;
}
.book-grid.physical {
  --wood: linear-gradient(105deg, #eee6d7, #faf5ea 68%, #f2ebdf);
  --plank: linear-gradient(
    #d1c4ae,
    #f6efe3 29%,
    #fffcf6 30%,
    #e6d8c4 53%,
    #c9b79f 57%,
    #4d351e30 58%,
    transparent
  );
  background: var(--wood);
  box-shadow: inset 0 4px 15px #66513b17;
  padding: 0 16px 15px;
  border-radius: 14px;
  overflow: clip;
  gap: 0;
  grid-template-columns: repeat(auto-fill, minmax(min(122px, 100%), 1fr));
}
.physical .book-card {
  position: relative;
  border: 0;
  background: none;
  padding: 0;
  aspect-ratio: 0.69;
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: flex-end;
  padding-bottom: 10px;
}
/* Adjacent shelf segments share a baseline, including a partial last row. */
.physical .book-card::before {
  content: '';
  position: absolute;
  bottom: -15px;
  height: 35px;
  inset-inline: 0;
  background: var(--plank);
  pointer-events: none;
}
.physical .book-card:last-child::before,
.physical .book-card:has(+ h2)::before,
.physical .book-card:has(+ #shelf-pick)::before {
  right: -1180px;
}
.physical h2 {
  margin: 22px 10px 0;
  color: var(--muted);
  font-size: 16px;
}
.volume {
  display: block;
  container-type: inline-size;
  position: relative;
  padding: 0;
  aspect-ratio: 0.69;
  background-position: center bottom;
  background-size: 100% auto;
  background-repeat: no-repeat;
  box-shadow:
    1px 0 #35281642,
    3px 2px 6px #3b2c1f4d,
    0 0 1px #21120680;
  border-radius: 1px 3px 2px 1px;
  transition: transform 0.18s;
  font-family: var(--serif);
}
.volume::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background:
    linear-gradient(90deg, #0004, #fff2 3%, #0002 6%, transparent 10%),
    linear-gradient(120deg, #fff1, transparent 65%, #0001);
  box-shadow: inset 0 0 0 1px #402f1612;
}
.volume[aria-pressed='true']::before {
  content: '';
  position: absolute;
  top: -2px;
  right: 9%;
  width: 9%;
  height: 14%;
  background: #c55235;
  box-shadow: inset 1px 0 #ffedb777;
  clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 77%, 0 100%);
  z-index: 1;
  filter: drop-shadow(1px 1px 1px #402f1652);
}
.volume:hover,
.volume:focus-visible {
  transform: translateY(-5px);
}
.book-card .volume .cover {
  position: absolute;
  inset: 0;
  max-width: none;
  height: 100%;
  border-radius: inherit;
  box-shadow: none;
}
.imprint,
.byline {
  position: absolute;
  left: 9%;
  right: 5%;
  overflow: hidden;
  line-height: 1.3;
}
.imprint {
  top: 11%;
  font-size: 17cqi;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.imprint.long {
  top: 6%;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  white-space: normal;
  font-size: 13cqi;
}
.byline {
  top: 31%;
  font-size: 9cqi;
  white-space: nowrap;
  text-overflow: ellipsis;
}
#shelf-pick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
  background: var(--card);
  border: 1px solid var(--line);
  padding: 10px 16px;
  border-radius: 14px;
  box-shadow: 0 -4px 20px #35281612;
  margin: 14px 0 0;
  grid-column: 1 / -1;
  scroll-margin-bottom: 12px;
}
.pick-info {
  flex: 1 1 210px;
  min-width: 0;
}
.pick-info .book-name {
  font-size: 18px;
  margin: 0;
  text-align: left;
  padding: 0;
  width: auto;
}
.pick-info .hint {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin: 0;
}
#shelf-pick .tools {
  margin: 0;
}
@media (max-width: 540px) {
  .book-grid.physical {
    padding-inline: 9px;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 330px) {
  .book-grid.physical {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (prefers-color-scheme: dark) {
  .book-grid.physical {
    --wood: linear-gradient(110deg, #252921, #363632 64%, #2b2c26);
    --plank: linear-gradient(
      #4c4238,
      #766556 29%,
      #98846f 30%,
      #715e50 53%,
      #514637 57%,
      #0006 58%,
      transparent
    );
  }
}
.book-grid.cards {
  grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr));
}
.book-grid.rows {
  display: block;
}
.rows .book-card {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  align-items: center;
  background: none;
  border-width: 0 0 1px 0;
  border-radius: 0;
}
.rows .front {
  display: none;
}
.rows .book-name {
  flex: 1;
  min-width: 130px;
  text-align: left;
  margin: 0;
}
.front {
  display: block;
  width: 100%;
}
.front .cover {
  display: block;
}
.jacket {
  display: flex;
  width: 100%;
  max-width: 110px;
  margin: auto;
  aspect-ratio: 2/3;
  align-items: center;
  justify-content: center;
  padding: 12px;
  overflow: hidden;
  border-radius: 2px 6px 6px 2px;
  box-shadow:
    inset 5px 0 3px #0001,
    2px 3px 6px #43352315;
  background: #2d564f;
  color: #fff9e8;
  text-align: center;
  font: 600 18px/1.5 var(--serif);
  letter-spacing: 0.04em;
}
.tone1 {
  background: #765542;
}
.tone2 {
  background: #5b6675;
}
.tone3 {
  background: #705053;
}
.sr {
  position: absolute;
  clip-path: inset(50%);
  width: 1px;
  height: 1px;
  overflow: hidden;
}
progress {
  height: 6px;
  width: 100%;
  max-width: 300px;
  border: none;
  appearance: none;
  border-radius: 5px;
  background: var(--line);
  accent-color: var(--mark);
}
progress::-webkit-progress-bar {
  background: var(--line);
  border-radius: 5px;
}
progress::-webkit-progress-value {
  background: var(--mark);
  border-radius: 5px;
}
.calendar {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  text-align: center;
  gap: 5px;
}
.cell {
  font-size: 17px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 9px 2px;
  min-height: 85px;
}
.cell small {
  display: block;
}
.cell.active,
.cell:hover {
  background: var(--tint);
  border-color: var(--pine);
}
.bars,
.heat {
  display: flex;
  gap: 3px;
  margin: 18px 0 6px;
  overflow-x: auto;
  padding: 4px;
}
.column {
  min-width: 24px;
  flex: 1;
  padding: 0;
}
.track {
  height: 95px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  border-bottom: 1px solid var(--line);
}
.track i {
  width: 55%;
  max-width: 20px;
  background: var(--mark);
  border-radius: 4px 4px 0 0;
}
.column:hover,
.spot:hover {
  outline: 2px solid var(--pine);
}
.missing {
  font-size: 12px;
  color: var(--muted);
}
.heat {
  display: grid;
  position: relative;
  grid-template-rows: 24px repeat(7, 15px);
  grid-auto-flow: column;
  grid-auto-columns: minmax(12px, 1fr);
  gap: 2px;
}
.heat small {
  white-space: nowrap;
  font-size: 11px;
  width: 0;
  overflow: visible;
}
.spot {
  background: var(--paper);
  padding: 0;
  font-size: 11px;
  border-radius: 3px;
  line-height: 1;
}
.level1 {
  border: 1px solid var(--line);
}
.level2 {
  background: #b7dfd1;
}
.level3 {
  background: #60ad95;
}
.level4 {
  background: var(--mark);
}
table {
  width: 100%;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  text-align: left;
}
td,
th {
  border-bottom: 1px solid var(--line);
  padding: 4px 0;
}
.graph {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  align-items: center;
  padding: 16px 0;
}
.hub {
  padding: 18px;
  border-radius: 12px;
  background: var(--tint);
  font-family: var(--serif);
}
.branch {
  position: relative;
  padding: 12px 0 12px 32px;
  border-left: 1px solid var(--pine);
}
.branch:before {
  content: '';
  position: absolute;
  width: 27px;
  left: 0;
  top: 32px;
  border-top: 1px solid var(--pine);
}
#handoff {
  position: fixed;
  z-index: 10;
  bottom: 16px;
  right: 16px;
  width: min(500px, calc(100% - 32px));
  box-shadow: 0 12px 50px #31281938;
  max-height: 90%;
  overflow: auto;
}
#request-text {
  width: 100%;
  height: 135px;
  display: block;
}
#search-results {
  max-height: 460px;
  overflow: auto;
}
.side {
  overflow: auto;
}
.side .foot {
  position: static;
  margin-top: 45px;
}
#recent-notes {
  margin-top: 20px;
  border-top: 1px solid var(--line);
}
.note-leaf,
.thought-leaf {
  display: block;
  width: 100%;
  text-align: left;
  padding: 20px 0;
  border-bottom: 1px solid var(--line);
}
.note-leaf {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  gap: 14px;
}
.note-leaf time {
  font-size: 13px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  margin-top: 4px;
}
.note-leaf strong,
.thought-leaf span {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
  white-space: pre-wrap;
  font: 500 18px/1.8 var(--serif);
}
.note-leaf small {
  display: block;
  margin-top: 6px;
}
.note-leaf:hover strong,
.thought-leaf:hover span {
  color: var(--pine);
  text-decoration: underline;
  text-underline-offset: 4px;
}
.thought-trail > h2 {
  font-size: clamp(21px, 2vw, 27px);
  margin: 6px 0;
}
.thought-trail .between {
  color: var(--amber);
}
.thought-leaf span {
  margin-top: 5px;
  color: var(--pine);
}
.thought-trail .thought-leaf span {
  display: block;
}
.thought-trail > .tools {
  margin-top: 18px;
}
.thought-write input,
.thought-write textarea {
  display: block;
  width: 100%;
  margin: 9px 0;
  line-height: 1.7;
  resize: vertical;
}
.thought-picker {
  margin-top: 14px;
}
.thought-choices {
  max-height: 320px;
  overflow: auto;
  padding: 3px;
}
.thought-picker .choice {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.thought-picker input {
  flex-shrink: 0;
}
@media (max-width: 600px) {
  .note-leaf {
    display: block;
    padding: 14px 0;
  }
  .note-leaf time {
    display: block;
    margin: 0 0 5px;
  }
  .note-leaf strong,
  .thought-leaf span {
    font-size: 17px;
  }
}
.topic-editor {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr));
  margin: 16px 0;
  gap: 12px;
}
.topic-editor input,
.topic-editor select {
  width: 100%;
}
.topic-editor label {
  font-size: 13px;
  color: var(--muted);
}
.topic-editor input::placeholder {
  color: transparent;
}
.topic-editor > input::placeholder {
  color: var(--muted);
}
@media (max-width: 1050px) {
  .layout {
    grid-template-columns: 184px minmax(0, 1fr);
  }
  main {
    padding: 20px;
  }
  .sheet {
    padding: 17px;
  }
  .split {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 820px) {
  .layout {
    display: block;
  }
  .side {
    display: block;
    padding: 12px 16px 0;
  }
  .side nav {
    justify-content: space-between;
    flex-wrap: nowrap;
    margin-top: 10px;
    gap: 2px;
  }
  .brand small {
    display: none;
  }
  .side nav button b,
  .desk button {
    display: inline;
    font-weight: 500;
  }
  .side nav button.secondary,
  .side nav button span {
    display: none;
  }
  .side nav button {
    padding: 9px 11px;
    font-size: 15px;
  }
  .desk > span {
    margin-right: auto;
  }
  .desk {
    flex-wrap: nowrap;
  }
  .desk input {
    flex: 1;
    width: auto;
  }
  .desk button {
    padding: 8px;
  }
  .sheet,
  .entry,
  .panel {
    padding: 15px;
  }
  .book-grid {
    grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
  }
  main {
    padding: 12px;
  }
  .overview {
    grid-template-columns: 1fr;
  }
  .overview .metrics {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 5px;
  }
  .metrics strong {
    font-size: 18px;
  }
  .metrics small,
  .cell small {
    font-size: 11px;
  }
  .calendar {
    gap: 2px;
  }
  .cell {
    font-size: 14px;
    min-height: 66px;
  }
  .graph {
    display: block;
  }
  .tools {
    gap: 5px;
  }
  .pill {
    padding: 7px 10px;
  }
  .feature blockquote {
    font-size: 21px;
  }
  .tabs button {
    padding: 8px 10px;
  }
  .search {
    width: 100%;
  }
  .search input {
    flex: 1;
  }
  .hint {
    font-size: 13px;
  }
  .tools select {
    max-width: 100%;
  }
}
@media (max-width: 420px) {
  .overview .metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .overview .metrics > div {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .metrics strong {
    font-size: 15px;
  }
  .overview {
    gap: 6px;
  }
  .pill {
    font-size: 13px;
  }
}
@media (prefers-color-scheme: dark) {
  :root {
    color-scheme: dark;
    --paper: #191d1b;
    --card: #222924;
    --ink: #f4ecda;
    --muted: #c6beaf;
    --tint: #34443d;
    --pine: #ade2c9;
    --amber: #efbd8a;
    --mark: #22ae8c;
    --line: #414b43;
  }
  .feature {
    background: #392e21;
    border-color: #5d4e3b;
  }
  .side nav button:hover,
  .notice,
  .tabs button,
  .reader-entry,
  .reader-card,
  .reading-actions button,
  .request-box {
    background: var(--tint);
    color: var(--ink);
  }
  .local-reading .muted,
  .panel .note-meta,
  .note-quote,
  .reading-count,
  .reader-card blockquote,
  .review-stats strong,
  .review-stats span,
  .card-body {
    color: var(--ink) !important;
  }
  .level2 {
    background: #155b48;
  }
  .level3 {
    background: #198165;
  }
}
@media (forced-colors: active), print {
  .spot,
  .track i {
    border: 1px solid currentColor;
  }
  .level2:after {
    content: '1';
  }
  .level3:after {
    content: '2';
  }
  .level4:after {
    content: '3';
  }
}
`;
