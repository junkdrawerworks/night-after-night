// Matching what someone types to a venue, a town or a date: used to find a show (js/mine.js) and a place
// (js/places.js).

const STATES = 'AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,DC District of Columbia,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming';
export const STATE = new Map(STATES.split(',').map(s => [s.slice(0, 2), s.slice(3)]));
export const plain = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’'.]/g, '').replace(/[^a-z0-9#]+/g, ' ').trim();
// "Saratoga Performing Arts Center (Saratoga Spa State Park)" → "spac"
export const initials = name => plain(name.replace(/\(.*?\)/g, '')).split(' ').map(w => w[0]).join('');
// "Hershey, PA" → "Pennsylvania", and nothing for a town abroad.
export const stateOf = town => STATE.get(/, ([A-Z]{2})$/.exec(town)?.[1]) || '';
