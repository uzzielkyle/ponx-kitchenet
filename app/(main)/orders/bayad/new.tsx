import NewBayad from '../../bayad/new';

/** Record bayad inside this tab, so going back returns here. */
export default function RecordBayadHere() {
	return <NewBayad detail="/(main)/orders/bayad/[id]" />;
}
