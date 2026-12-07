import { getSetting, setSetting } from './settings';
import { DEFAULT_TEMPLATE, type CaptionTemplate } from '../../domain/caption/index.ts';

export function getTemplate(): CaptionTemplate {
	return {
		header: getSetting('caption_header') ?? DEFAULT_TEMPLATE.header,
		item: getSetting('caption_item') ?? DEFAULT_TEMPLATE.item,
		footer: getSetting('caption_footer') ?? DEFAULT_TEMPLATE.footer,
	};
}

export function saveTemplate(t: CaptionTemplate): void {
	setSetting('caption_header', t.header);
	setSetting('caption_item', t.item);
	setSetting('caption_footer', t.footer);
}
