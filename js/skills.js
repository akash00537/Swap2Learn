import { del, get, post } from './api.js';
export async function clearAvailability() {
	return del('/skills/availability');
}
export {get,post};
