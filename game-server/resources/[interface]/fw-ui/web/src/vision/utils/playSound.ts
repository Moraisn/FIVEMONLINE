import categoryWhooshSound from '@assets/sounds/categoryWhoosh.wav';
import cartCheckoutSound from '@assets/sounds/cartCheckout.wav';
import cartAddSound from '@assets/sounds/cartAdd.wav';
import sound2 from "@assets/sounds/onClick.mp3";
import sound3 from "@assets/sounds/boutiqueEnter.mp3";
import sound4 from "@assets/sounds/boutiqueLeave.mp3";
import sound5 from "@assets/sounds/onDoubleClick.wav";
import sound6 from "@assets/sounds/onSelect.wav";
import sound7 from "@assets/sounds/onClick2.wav";

export const playOnHoverSound = () => {
	// Le survol des menus reste silencieux ; les appels existants sont conservés.
};

export const playOnClickSound = () => {
	const audio = new Audio(sound2);
	audio.volume = .5;
	void audio.play().catch(() => {});
};

export const playOnClick2Sound = () => {
	const audio = new Audio(sound7);
	audio.volume = .5;
	void audio.play().catch(() => {});
};

export const playOnDoubleClickSound = () => {
	const audio = new Audio(sound5);
	audio.volume = .5;
	void audio.play().catch(() => {});
};

export const playOnSelectSound = () => {
	const audio = new Audio(sound6);
	audio.volume = .5;
	void audio.play().catch(() => {});
};

export const playBoutiqueEnter = () => {
	const audio = new Audio(sound3);
	audio.volume = 0.15;
	void audio.play().catch(() => {});
};

export const playBoutiqueLeave = () => {
	const audio = new Audio(sound4);
	audio.volume = 0.15;
	void audio.play().catch(() => {});
};

export const playCartAddSound=()=>{const audio=new Audio(cartAddSound);audio.volume=.18;void audio.play().catch(()=>{});};

export const playCartCheckoutSound=()=>{const audio=new Audio(cartCheckoutSound);audio.volume=.18;void audio.play().catch(()=>{});};

export const playCategoryWhoosh=()=>{const audio=new Audio(categoryWhooshSound);audio.volume=.10;void audio.play().catch(()=>{});};
