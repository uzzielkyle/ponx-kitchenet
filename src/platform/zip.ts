import { zip as rnZip, unzip as rnUnzip } from 'react-native-zip-archive';

const path = (uri: string) => decodeURI(uri.replace(/^file:\/\//, ''));

export const zipSupported = true;
export async function zipDir(dirUri: string, zipUri: string): Promise<void> {
	await rnZip(path(dirUri), path(zipUri));
}
export async function unzipTo(zipUri: string, dirUri: string): Promise<void> {
	await rnUnzip(path(zipUri), path(dirUri));
}
