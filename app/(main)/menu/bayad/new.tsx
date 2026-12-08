import NewBayad from '../../bayad/new';

/** Record bayad inside the Menu tab, so going back returns here. */
export default function RecordBayadHere() {
	return <NewBayad detail="/(main)/menu/bayad/[id]" />;
}
