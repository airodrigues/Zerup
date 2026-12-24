// Ilustrações vetoriais do estudo. Cada cena usa o mesmo recorte nos dois temas.
const shore = `<svg viewBox="0 0 352 215" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
 <defs>
  <path id="leaf" d="M0 0Q23-29 54-15Q42-17 29-10L30-15L26-9L16-7L17-11L13-6Z"/>
 </defs>
 <circle cx="235" cy="68" r="41" fill="#f3af66"/>
 <path d="M9 138L20 124Q47 92 68 109L99 126Q130 139 157 111Q186 83 203 99L219 117Q242 134 261 107L277 90Q291 75 304 102L335 142Z" fill="#99c1b8"/>
 <path d="M76 139Q104 132 123 110C138 92 144 40 167 39C196 36 187 103 212 120L241 141Z" fill="#548880"/>
 <path d="M166 39Q149 57 155 95L160 83Q154 118 177 139H238Q201 126 195 89Q187 34 166 39" fill="#346260"/>
 <path d="M115 131Q138 118 145 89M189 106L195 120M151 63L147 80" stroke="#b4d5c8" stroke-width="2" stroke-linecap="round"/>
 <path d="M215 142L242 128Q260 122 273 126C296 132 298 108 314 113L345 142Z" fill="#467872"/>
 <path d="M8 141L56 121L99 130L124 151L22 148" fill="#305650"/>
 <path d="M6 143H346L326 172Q304 187 267 190L115 197L22 176Z" fill="#85c7c0"/>
 <path d="M8 143H346M124 166h29m-67-13h33m52-3h26m-14 27h17m67-22h26m-19 16h36m-82 10h25" stroke="#e7f3dd" stroke-width="2.3" stroke-linecap="round"/>
 <path d="M201 168h46l-7 7h-32Z" fill="#233f40"/><path d="M225 129v36h-22Z" fill="#fff8e5"/><path d="M228 142v23h16Z" fill="#db704b"/>
 <path d="M11 177Q70 145 145 177Q203 207 285 188Q178 227 42 201Z" fill="#f3ca8c"/>
 <path d="M17 173Q65 152 148 179Q203 206 285 188" stroke="#fff7dc" stroke-width="4"/>
 <g stroke="#253f40" stroke-width="1.6" stroke-linecap="round">
 <path d="M161 44L309 14M164 41L303 13M165 44V33m-5 2h11M258 24v10"/>
 <rect x="247" y="33" width="23" height="17" rx="5" fill="#e67e51"/><path d="M250 37h17v7h-17z" fill="#fff7df"/><path d="M258 37v7"/>
 </g>
 <g stroke="var(--accent)" stroke-width="2" stroke-linecap="round"><path d="M104 41q5-1 8 4q2-6 7-6M84 57q4-1 7 3q2-5 6-6M299 67q5-2 9 3q3-5 8-4"/></g>
 <path d="M68 182Q81 123 55 79Q72 102 80 137L81 183" fill="#76533c"/>
 <g fill="#244947"><use href="#leaf" transform="translate(56 81) rotate(7)"/><use href="#leaf" transform="translate(56 81) rotate(44)"/><use href="#leaf" transform="translate(56 81) rotate(81) scale(.84)"/><use href="#leaf" transform="translate(56 81) scale(-1 1) rotate(6)"/><use href="#leaf" transform="translate(56 81) scale(-1 1) rotate(55)"/><use href="#leaf" transform="translate(56 81) rotate(-29) scale(.83)"/></g>
 <path d="M6 192Q17 167 45 175Q21 155 27 151Q51 151 62 172Q69 153 89 154Q88 167 79 176Q111 158 126 180Q108 178 103 190Q143 178 159 207Q86 213 6 192Z" fill="#305d51"/>
 <path d="M277 190Q286 161 309 169Q304 143 326 137Q330 154 324 164Q341 150 350 158L341 181Z" fill="#2b544c"/>
 <path d="M17 188q23-11 36-2m13 6q18-17 39-17m189 7l10-7m19-3l14-10" stroke="#81b5a3" stroke-width="2" stroke-linecap="round"/>
</svg>`;
function tile(type) {
 if(type==='beach')return '<div class="tile beach">'+shore+'</div>';
 const shapes = {
 home:'<path fill="#9aaf83" d="M0 42L60 31V60H0Z"/><path fill="#fff7df" d="M12 27L28 13L47 28V48H12Z"/><path fill="#b46846" d="M6 28L28 8L53 28H45L28 15L14 28Z"/><path fill="#33554c" d="M25 48V33H35V48M15 30H21V37H15ZM39 30H44V37H39Z"/><circle fill="#567857" cx="49" cy="42" r="8"/>',
 pizza:'<circle cx="30" cy="30" r="23" fill="#ae5835"/><circle cx="30" cy="30" r="19" fill="#ffd77a"/><path d="M30 30L55 23L51 47Z" fill="#f7c1a0"/><g fill="#c85039"><circle cx="20" cy="23" r="5"/><circle cx="35" cy="18" r="4"/><circle cx="23" cy="40" r="5"/><circle cx="35" cy="40" r="3"/></g><path d="M21 30q6-6 9 0q-3 5-9 0M34 24q6-5 8 0q-4 5-8 0" fill="#55715a"/>'
 };
 return `<div class="tile ${type}"><svg viewBox="0 0 60 60" aria-hidden="true">${shapes[type]}</svg></div>`
}
