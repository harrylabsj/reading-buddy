export const studyStyles = /* CSS */ `:root {
  --paper: #f7f4eb;
  --card: #fffdf8;
  --ink: #342e26;
  --muted: #716659;
  --amber: #8a5028;
  --line: #e6dece;
  --pine: #24564c;
  --tint: #e5eee6;
  --mark: #00856b;
  --serif: Georgia, "Songti SC", STSong, serif;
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
  content: "";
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
  padding: 16px 22px;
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
  font: 400 clamp(16px, 1.35vw, 19px) / 1.85 var(--serif);
  margin: 10px 0 8px;
  max-height: none;
  overflow: visible;
}
.feature blockquote.clipped {
  cursor: pointer;
}
.feature .idea {
  font-size: 14px;
  line-height: 1.8;
  max-height: none;
  overflow: visible;
}
.feature > .hint {
  font-size: 12px;
  line-height: 1.65;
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
  content: "";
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
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background:
    linear-gradient(90deg, #0004, #fff2 3%, #0002 6%, transparent 10%),
    linear-gradient(120deg, #fff1, transparent 65%, #0001);
  box-shadow: inset 0 0 0 1px #402f1612;
}
.volume[aria-pressed="true"]::before {
  content: "";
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
  content: "";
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
  .side nav button b {
    display: inline;
    font-weight: 500;
  }
  .side nav button span {
    display: none;
  }
  .side nav button {
    padding: 8px;
    font-size: 14px;
    white-space: nowrap;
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
  .desk .live-refresh-btn {
    display: inline-flex;
    padding: 4px 10px;
    font-size: 12px;
  }
  main {
    padding: 16px 14px 28px;
  }
  .sheet,
  .entry,
  .panel {
    padding: 14px;
    margin-bottom: 12px;
  }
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

/* Real-cover shelf views (card / cover / physical shelf) */
.shelf-modes {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items: center;
}
.shelf-modes .pill {
  border-radius: 8px;
  padding: 7px 14px;
  font-size: 13px;
}
#shelf-options {
  align-items: center;
  margin: 4px 0 6px;
}
#shelf-options details {
  flex: 0 1 auto;
}
.cover-cache-btn {
  font-size: 12px;
  color: var(--muted);
}
.cover-ph {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  aspect-ratio: 3 / 4;
  width: 100%;
  padding: 10px 8px;
  border-radius: 8px;
  background: #eee9de;
  border: 1px dashed #d6ccb8;
  color: #8c8070;
  text-align: center;
  font-style: normal;
}
.cover-ph small {
  font-size: 11px;
  color: #8c8070;
}
.cover-ph em {
  font-style: normal;
  font-size: 11px;
  line-height: 1.4;
  color: #6f6557;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.spine .cover-ph {
  max-width: 44px;
  flex: 0 0 44px;
  padding: 3px 2px;
}
.spine .cover-ph em {
  display: none;
}
.spine .cover-ph small {
  font-size: 9px;
}
.card-grid {
  grid-template-columns: repeat(auto-fill, minmax(min(196px, 100%), 1fr));
  gap: 22px 18px;
}
.book-grid.card-grid .book-card {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px;
  text-align: left;
}
.card-cover-wrap {
  display: block;
  width: 100%;
  padding: 0;
  border-radius: 8px;
  position: relative;
}
.card-cover {
  display: block;
  width: 100%;
  aspect-ratio: 3 / 4;
  object-fit: cover;
  border-radius: 8px;
  box-shadow: 0 2px 8px #3b2c1f22;
}
.card-cover-wrap[aria-pressed="true"] .card-cover,
.cover-card[aria-pressed="true"] .cover-card-img,
.shelf-book[aria-pressed="true"] .shelf-cover {
  outline: 3px solid var(--pine);
  outline-offset: 2px;
}
.card-details .card-title {
  font-size: 15px;
  font-weight: 600;
  text-align: left;
  margin: 10px 0 2px;
  line-height: 1.45;
  -webkit-line-clamp: 2;
  min-height: 2.9em;
}
.card-details .card-author {
  font-size: 12px;
  color: var(--muted);
  margin: 2px 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.card-details .card-meta {
  font-size: 11.5px;
  color: var(--muted);
  margin: 4px 0 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cover-grid {
  grid-template-columns: repeat(auto-fill, minmax(min(104px, 100%), 1fr));
  gap: 16px 12px;
}
.book-grid.cover-grid .book-card {
  background: none;
  border: 0;
  padding: 0;
  text-align: center;
}
.cover-card {
  display: block;
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 4;
  padding: 0;
  border-radius: 8px;
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease;
}
.cover-card:hover {
  transform: translateY(-2px);
}
.cover-card-img {
  display: block;
  width: 100%;
  height: 100%;
  aspect-ratio: 3 / 4;
  object-fit: cover;
  border-radius: 8px;
  box-shadow: 0 2px 6px #0000002e;
}
.cover-card .cover-gloss {
  position: absolute;
  inset: 0;
  border-radius: 8px;
  pointer-events: none;
  background: linear-gradient(
    115deg,
    #ffffff22 0%,
    transparent 34%,
    transparent 75%,
    #00000014 100%
  );
}
.cover-card-title {
  display: block;
  margin-top: 7px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: center;
}
.shelf-mode {
  --shelf-plank: 52px;
  position: relative;
  isolation: isolate;
  grid-template-columns: repeat(auto-fill, minmax(min(92px, 100%), 1fr));
  row-gap: var(--shelf-plank);
  column-gap: 14px;
  align-items: end;
  padding: 18px 18px 22px;
  border-radius: 14px;
  background: linear-gradient(105deg, #efe8da, #f7f2e7 55%, #ede4d3);
}
.shelf-mode .shelf-item {
  position: relative;
  z-index: 1;
  align-self: end;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}
.shelf-book {
  display: block;
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 4;
  padding: 0;
  border-radius: 1px 3px 3px 1px;
  transition: transform 0.16s ease;
}
.shelf-book:hover {
  transform: translateY(-4px);
}
.shelf-cover {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 1px 3px 3px 1px;
  box-shadow: 2px 4px 8px #35281638;
}
.shelf-book .book-sheen {
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: inherit;
  background: linear-gradient(
    90deg,
    #0000002b 0%,
    #ffffff2e 4%,
    transparent 9%,
    transparent 92%,
    #00000012 100%
  );
}
.shelf-boards {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
}
.shelf-board {
  position: absolute;
  left: 12px;
  right: 12px;
  height: 12px;
  transform: translateY(-12px);
  border-radius: 1px 1px 3px 3px;
  background: linear-gradient(#f9f5ec, #d8cbb5 38%, #b9a78c 100%);
  box-shadow:
    0 9px 14px #4d351e2b,
    0 18px 26px #4d351e1a;
}
.shelf-board::before {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 100%;
  height: 10px;
  background: linear-gradient(#e7dece, #f4efe4);
  clip-path: polygon(1% 0, 99% 0, 100% 100%, 0 100%);
}
@media (prefers-color-scheme: dark) {
  .cover-ph {
    background: #252c28;
    border-color: #465047;
  }
  .shelf-mode {
    background: linear-gradient(110deg, #242a26, #2f3631 60%, #232925);
  }
  .shelf-board {
    background: linear-gradient(#6c6152, #4a4136);
  }
  .shelf-board::before {
    background: #7b6f5e;
  }
}
@media (max-width: 540px) {
  .shelf-mode {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    padding-inline: 10px;
    column-gap: 8px;
  }
}

/* Obsidian-style reading statistics */
.stats-hero .stats-figure {
  font: 500 clamp(30px, 4vw, 46px) / 1.25 var(--serif);
  color: var(--pine);
  letter-spacing: 0.01em;
  margin: 4px 0 8px;
}
.stats-kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
  gap: 14px;
  margin: 14px 0;
}
.stats-kpi {
  padding: 14px 16px;
  border-radius: 14px;
  background: var(--card);
  border: 1px solid var(--line);
}
.stats-kpi small {
  display: block;
  font-size: 12px;
  color: var(--muted);
}
.stats-kpi strong {
  display: block;
  margin-top: 8px;
  font: 500 24px/1.3 var(--serif);
  color: var(--ink);
}
.rhythm-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}
.rhythm-item span {
  display: block;
  font-size: 12px;
  color: var(--muted);
}
.rhythm-item strong {
  display: block;
  font: 500 22px/1.4 var(--serif);
  margin: 6px 0 4px;
}
.rhythm-item small {
  display: block;
  font-size: 11px;
  color: var(--muted);
}
.month-cal {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  margin: 12px 0;
}
.cal-wd {
  text-align: center;
  color: var(--muted);
  font-size: 11px;
}
.cal-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 54px;
  padding: 4px 2px;
  border-radius: 8px;
  background: #f3f0e8;
  border: 1px solid transparent;
  font-size: 13px;
}
.cal-cell small {
  font-size: 10px;
  color: #5f665f;
  margin-top: 2px;
}
.cal-cell.lv-miss,
.cal-cell.lv0 {
  color: var(--muted);
}
.cal-cell.lv1 {
  background: #e4f0e9;
}
.cal-cell.lv2 {
  background: #c7e1d3;
}
.cal-cell.lv3 {
  background: #96c7ad;
}
.cal-cell.lv4 {
  background: #5aa483;
  color: #102c22;
}
.cal-cell.lv3 small,
.cal-cell.lv4 small {
  color: #153329;
}
.cal-cell.future {
  opacity: 0.45;
}
.stats-top .top-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.top-rank {
  flex: 0 0 20px;
  font: 600 15px var(--serif);
  color: var(--muted);
  text-align: center;
}
.top-cover {
  width: 44px;
  height: 60px;
  flex: 0 0 44px;
  object-fit: cover;
  border-radius: 5px;
  box-shadow: 0 2px 5px #0002;
}
.top-cover.cover-ph-mini {
  font-size: 10px;
  color: #8c8070;
  padding: 2px;
}
.top-body {
  flex: 1;
  min-width: 0;
}
.top-title {
  font-size: 14px;
  text-align: left;
  font-weight: 600;
  padding: 0;
}
.top-body .hint {
  margin: 2px 0 6px;
  font-size: 12px;
}
.top-track {
  height: 6px;
  border-radius: 3px;
  background: var(--line);
  overflow: hidden;
}
.top-track i {
  display: block;
  height: 100%;
  background: var(--pine);
  border-radius: 3px;
}
.top-time {
  flex: 0 0 auto;
  font-size: 12px;
  color: var(--muted);
}
.stats-pref {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.stats-pref > h2 {
  grid-column: 1 / -1;
}
.pref-card {
  background: var(--paper);
  border-radius: 12px;
  padding: 14px 16px;
  min-width: 0;
}
.pref-card.pref-wide {
  grid-column: 1 / -1;
}
.pref-card h3 {
  font: 600 15px/1.5 var(--serif);
  margin: 0 0 6px;
}
.hour-bars {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  margin: 10px 0 4px;
}
.hour-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
}
.hour-track {
  height: 64px;
  width: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.hour-track i {
  display: block;
  width: 68%;
  background: var(--pine);
  border-radius: 2px 2px 0 0;
}
.hour-col small {
  font-size: 10px;
  color: var(--muted);
  margin-top: 4px;
  height: 14px;
  line-height: 14px;
}
.pref-row {
  display: grid;
  grid-template-columns: minmax(64px, 110px) minmax(50px, 1fr) auto;
  align-items: center;
  gap: 10px;
  margin: 9px 0;
  font-size: 12px;
}
.pref-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pref-track {
  height: 8px;
  background: var(--line);
  border-radius: 4px;
  overflow: hidden;
}
.pref-track i {
  display: block;
  height: 100%;
  background: var(--pine);
  border-radius: 4px;
}
.pref-val {
  color: var(--muted);
  white-space: nowrap;
}
.pub-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: baseline;
  margin-top: 8px;
}
.pub-tag {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 2px 8px;
  color: var(--ink);
}
.annual-tools > summary {
  cursor: pointer;
  font-weight: 600;
}
/* Phase 2: resume card, evolution timeline, open questions, dual-track calendar */
.resume-card {
  border-left: 4px solid var(--pine);
  background: var(--card);
}
.resume-card.is-empty,
.evolution.is-empty,
.open-questions.is-empty,
.sheet.is-empty {
  border-style: dashed;
  background: color-mix(in srgb, var(--card) 75%, var(--paper));
}
.sync-fold {
  margin-top: 12px;
}
.sync-fold > summary {
  cursor: pointer;
  color: var(--pine);
  font-size: 13px;
  font-weight: 500;
}
.copy-toast {
  position: fixed;
  left: 50%;
  bottom: 28px;
  transform: translateX(-50%);
  z-index: 60;
  background: var(--pine);
  color: var(--paper);
  padding: 10px 20px;
  border-radius: 999px;
  font-size: 13px;
  box-shadow: 0 8px 24px rgba(32, 42, 37, 0.22);
  max-width: min(92vw, 460px);
  text-align: center;
}
.desk .live-refresh-btn {
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  font-size: 12px;
  color: var(--pine);
  border-color: var(--pine);
}
.star-btn.is-starred {
  background: #f6eadb;
  border-color: var(--amber);
  color: var(--amber);
}
.resume-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.resume-next {
  margin-top: 8px;
  font-family: var(--serif);
  color: var(--pine);
  font-size: 15px;
  line-height: 1.75;
}
.shift-badge {
  display: inline-block;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--tint);
  color: var(--pine);
  font-weight: 500;
}
.shift-badge.is-revised {
  background: #f6eadb;
  color: var(--amber);
}
.evo-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 14px 0;
  padding-left: 16px;
  border-left: 2px solid var(--line);
}
.evo-step {
  position: relative;
  padding: 12px 14px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 8px;
}
.evo-step::before {
  content: "";
  position: absolute;
  left: -23px;
  top: 18px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--pine);
  border: 2px solid var(--paper);
}
.evo-step.is-revised::before {
  background: var(--amber);
}
.evo-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 6px;
  color: var(--muted);
  font-size: 12px;
}
.evo-topic {
  color: var(--pine);
}
.evo-q {
  font-family: var(--serif);
  font-size: 14px;
  color: var(--ink);
  margin: 4px 0;
}
.evo-ai {
  font-size: 13px;
  color: var(--muted);
  margin-top: 6px;
  padding-left: 10px;
  border-left: 2px solid var(--line);
  line-height: 1.75;
}
.open-q-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}
.open-q-row .thought-leaf {
  flex: 1;
  margin: 0;
}
.open-q-sub {
  display: block;
  color: var(--muted);
  margin-top: 2px;
}
.calendar .cell {
  position: relative;
}
.calendar .cell.has-read-light {
  background: color-mix(in srgb, var(--tint) 55%, var(--card));
}
.calendar .cell.has-read-deep {
  background: var(--tint);
}
.thought-dot {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--amber);
}
@media (max-width: 680px) {
  .rhythm-grid,
  .stats-pref {
    grid-template-columns: 1fr;
  }
  .cal-cell {
    min-height: 44px;
  }
  .open-q-row {
    flex-direction: column;
    align-items: stretch;
  }
}

@media (forced-colors: active), print {
  .spot,
  .track i {
    border: 1px solid currentColor;
  }
  .level2:after {
    content: "1";
  }
  .level3:after {
    content: "2";
  }
  .level4:after {
    content: "3";
  }
}

/* Obsidian 书架分组三视图：文件夹横向卡 / 2×2 拼图 / 书立白盒层板 */
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}
.folder-nav {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 14px;
  padding: 2px 0 8px;
}
.folder-nav-name {
  font: 600 20px/1.35 var(--serif);
  color: var(--ink);
}
.folder-nav p {
  margin: 0;
  font-size: 12.5px;
  color: var(--muted);
}
.folder-icon {
  position: relative;
  display: inline-block;
  flex: none;
  width: 16px;
  height: 12px;
  margin-top: 3px;
  border-radius: 2px;
  background: #78827b;
}
.folder-icon::before {
  content: "";
  position: absolute;
  left: 0;
  top: -3px;
  width: 7px;
  height: 4px;
  border-radius: 2px 2px 0 0;
  background: #78827b;
}

/* 卡片视图：书籍横向卡（封面在左 72×98，详情在右） */
.book-grid.card-grid {
  grid-template-columns: repeat(auto-fill, minmax(min(254px, 100%), 1fr));
  gap: 14px;
  align-items: stretch;
}
.book-grid.card-grid > .card-item {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #f6f4ee;
}
.book-grid.card-grid .card-cover-wrap {
  display: block;
  width: 72px;
  flex: 0 0 72px;
  height: 98px;
  padding: 0;
  border-radius: 7px;
}
.book-grid.card-grid .card-cover {
  display: block;
  width: 72px;
  height: 98px;
  aspect-ratio: auto;
  object-fit: cover;
  border-radius: 7px;
  box-shadow: 0 2px 6px rgba(40, 30, 15, 0.16);
}
.book-grid.card-grid .card-cover-wrap .cover-ph {
  width: 72px;
  height: 98px;
  padding: 4px;
  border-radius: 7px;
}
.book-grid.card-grid .card-cover-wrap .cover-ph small {
  font-size: 10px;
}
.book-grid.card-grid .card-cover-wrap .cover-ph em {
  display: none;
}
.book-grid.card-grid .card-details {
  flex: 1;
  min-width: 0;
}
.book-grid.card-grid .card-details .card-title {
  margin: 0 0 3px;
  min-height: 0;
  font-size: 14.5px;
  line-height: 1.4;
}

/* 卡片视图：文件夹横向卡（三封扇形叠放 + 名称、本数、书名预览） */
.book-grid.card-grid > .folder-card-wrap {
  padding: 0;
  border: 0;
  background: transparent;
}
.folder-card-btn {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #f6f4ee;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    transform 0.15s ease;
}
.folder-card-btn:hover {
  background: #eeebe2;
}
.folder-stack {
  position: relative;
  width: 88px;
  height: 108px;
  flex: 0 0 88px;
}
.folder-stack-cover {
  position: absolute;
  top: 6px;
  width: 66px;
  height: 96px;
  object-fit: cover;
  border-radius: 4px;
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.28),
    0 4px 10px -4px rgba(0, 0, 0, 0.3);
}
.folder-stack-cover.is-front {
  left: 21px;
  transform: rotate(2deg);
  z-index: 3;
}
.folder-stack-cover.is-mid {
  left: 10px;
  transform: rotate(-2deg);
  filter: brightness(0.9);
  z-index: 2;
}
.folder-stack-cover.is-back {
  left: 0;
  transform: rotate(-7deg);
  filter: brightness(0.78);
  z-index: 1;
}
.folder-stack-empty {
  display: grid;
  place-items: center;
  font-size: 11px;
  color: var(--muted);
  position: absolute;
  top: 6px;
  left: 11px;
  width: 66px;
  height: 96px;
  border: 1px dashed #c8c1b2;
  border-radius: 4px;
  background: #fbfaf6;
}
.folder-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.folder-info-title {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.folder-name {
  overflow: hidden;
  font: 600 15px/1.35 var(--serif);
  color: var(--ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.folder-count-line {
  font-size: 12px;
  color: var(--muted);
}
.folder-preview {
  overflow: hidden;
  font-size: 12px;
  line-height: 1.5;
  color: #9a9387;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.folder-match {
  font-size: 11.5px;
  color: var(--pine);
}

/* 封面视图：文件夹 2×2 拼图 + 本数角标；散书 3:4 原封 */
.book-grid.folder-mixed:not(.shelf-mode) {
  grid-template-columns: repeat(auto-fill, minmax(min(100px, 100%), 1fr));
  gap: 14px 12px;
  margin-top: 8px;
}
.book-grid.cover-grid.folder-mixed:not(.shelf-mode) > .book-card,
.book-grid.cover-grid.folder-mixed:not(.shelf-mode) > .folder-tile-item {
  padding: 0;
  border: 0;
  background: transparent;
}
.folder-tile-btn {
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.folder-covers {
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
  gap: 4px;
  width: 100%;
  aspect-ratio: 3 / 4;
  padding: 7px;
  box-sizing: border-box;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #efede6;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.05);
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease;
}
.folder-tile-btn:hover .folder-covers {
  transform: translateY(-2px);
  box-shadow: 0 5px 12px rgba(0, 0, 0, 0.1);
}
.folder-covers[data-count="1"] {
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
}
.folder-covers[data-count="2"] {
  grid-template-rows: minmax(0, 1fr);
}
.folder-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border-radius: 3px;
  background: #fbfaf6;
}
.folder-cover {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.folder-empty {
  grid-column: 1 / -1;
  grid-row: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--muted);
  font-size: 11px;
}
.folder-empty::after {
  content: "封面未缓存";
}
.folder-count-badge {
  position: absolute;
  top: 11px;
  right: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 23px;
  padding: 0 6px;
  box-sizing: border-box;
  border: 1px solid #e2ddd2;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.96);
  color: #2f3631;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);
}
.folder-grid-title,
.folder-face,
.folder-back {
  display: none;
}

/* 拟物视图：书立白盒与单封面立在透视白色层板上 */
.book-grid.shelf-mode {
  --shelf-slot: 168px;
  --shelf-plank: 60px;
  grid-template-columns: repeat(auto-fill, minmax(min(112px, 100%), 1fr));
  column-gap: 22px;
  row-gap: var(--shelf-plank);
  align-items: end;
  margin: 0 8px;
  padding: 26px 34px var(--shelf-plank);
  background: transparent;
}
.book-grid.shelf-mode > .shelf-item,
.book-grid.shelf-mode > .folder-tile-item {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  height: var(--shelf-slot);
  padding: 0;
  border: 0;
  background: transparent;
}
.shelf-mode .shelf-book {
  display: block;
  position: relative;
  width: auto;
  height: var(--shelf-slot);
  padding: 0;
  border: 0;
  border-radius: 2px 4px 4px 2px;
  background: transparent;
  box-shadow:
    0 1px 1px rgba(0, 0, 0, 0.18),
    2px 3px 4px rgba(0, 0, 0, 0.12),
    6px 10px 16px -6px rgba(0, 0, 0, 0.32);
}
.shelf-mode .shelf-cover {
  display: block;
  width: auto;
  height: var(--shelf-slot);
  max-width: 118px;
  object-fit: cover;
  border-radius: 2px 4px 4px 2px;
  box-shadow: none;
}
.shelf-mode .shelf-book > .cover-ph {
  display: flex;
  width: 92px;
  height: var(--shelf-slot);
  border-radius: 3px;
}
.shelf-mode .shelf-book .book-sheen {
  border-radius: inherit;
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.3) 0, rgba(0, 0, 0, 0.1) 2px, rgba(255, 255, 255, 0.25) 3.5px, rgba(0, 0, 0, 0.08) 8px, transparent 11px),
    linear-gradient(160deg, rgba(255, 255, 255, 0.14), transparent 35%);
}
.shelf-mode .folder-tile-btn {
  width: 104px;
  height: var(--shelf-slot);
  overflow: visible;
}
.shelf-mode .folder-tile-btn:hover .folder-covers {
  transform: none;
  box-shadow: none;
}
.shelf-mode .folder-back {
  display: block;
  position: absolute;
  left: 0;
  right: -9px;
  bottom: 52%;
  z-index: 0;
  height: 9px;
  background: linear-gradient(180deg, #cfcfd5, #e9e9ed);
  clip-path: polygon(9px 0, 100% 0, calc(100% - 9px) 100%, 0 100%);
}
.shelf-mode .folder-covers {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: block;
  width: auto;
  height: auto;
  aspect-ratio: auto;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  overflow: visible;
}
.shelf-mode .folder-cell {
  position: absolute;
  bottom: 30%;
  width: 62%;
  aspect-ratio: 2 / 3;
  border-radius: 2px;
  background: #e5e5ea;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.22);
}
.shelf-mode .folder-cell:nth-child(1) {
  left: 4%;
  transform: rotate(-4deg);
}
.shelf-mode .folder-cell:nth-child(2) {
  left: 19%;
}
.shelf-mode .folder-cell:nth-child(3) {
  left: 34%;
  transform: rotate(4deg);
}
.shelf-mode .folder-cell:nth-child(n + 4),
.shelf-mode .folder-empty,
.shelf-mode .folder-count-badge,
.shelf-mode .folder-grid-title,
.shelf-mode .folder-match {
  display: none;
}
.shelf-mode .folder-covers[data-count="1"] .folder-cell {
  left: 19%;
}
.shelf-mode .folder-covers[data-count="2"] .folder-cell:nth-child(1) {
  left: 10%;
}
.shelf-mode .folder-covers[data-count="2"] .folder-cell:nth-child(2) {
  left: 28%;
  transform: rotate(4deg);
}
.shelf-mode .folder-cover {
  border-radius: inherit;
}
.shelf-mode .folder-face {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 52%;
  padding: 0 8px;
  box-sizing: border-box;
  border-radius: 3px 2px 3px 3px;
  background: linear-gradient(180deg, #ffffff, #ececf0);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.95),
    inset 0 -1px 0 rgba(0, 0, 0, 0.06),
    0 1px 1px rgba(0, 0, 0, 0.14),
    8px 12px 18px -8px rgba(0, 0, 0, 0.34);
  color: #3a3a3c;
  line-height: 1.3;
}
.folder-face-name {
  max-width: 100%;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.folder-face-count {
  color: #8e8e93;
  font-size: 11px;
}
.shelf-mode .shelf-boards {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}
.shelf-mode .shelf-board {
  position: absolute;
  left: 0;
  right: 0;
  height: 24px;
  transform: none;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.shelf-mode .shelf-board::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: auto;
  height: 11px;
  background: linear-gradient(180deg, #dcd7cd, #ece8df);
  clip-path: polygon(18px 0, calc(100% - 18px) 0, 100% 100%, 0 100%);
}
.shelf-mode .shelf-board::after {
  content: "";
  position: absolute;
  top: 10px;
  left: 0;
  right: 0;
  height: 14px;
  border-radius: 2px 2px 7px 7px;
  background: linear-gradient(180deg, #f7f4ee, #e5e0d5);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    inset 0 -1px 0 rgba(0, 0, 0, 0.12),
    0 10px 14px -8px rgba(60, 45, 25, 0.25),
    0 22px 30px -14px rgba(60, 45, 25, 0.16);
}
@media (max-width: 640px) {
  .book-grid.shelf-mode {
    --shelf-slot: 126px;
    --shelf-plank: 50px;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    column-gap: 12px;
    padding-inline: 16px;
  }
  .shelf-mode .shelf-cover {
    height: var(--shelf-slot);
    max-width: 92px;
  }
  .shelf-mode .folder-tile-btn {
    width: 84px;
  }
  .folder-face-name {
    font-size: 11px;
  }
  .folder-face-count {
    font-size: 10px;
  }
}
.ai-insight-item {
  padding-top: 14px;
  margin-top: 14px;
  border-top: 1px solid var(--line);
}
.ai-insight-item:first-of-type {
  padding-top: 4px;
  margin-top: 8px;
  border-top: 0;
}
`;
