import OrderEdit from '../../orders/[id]';

/** An order opened from Day summary, inside the Menu tab so Back returns there. */
export default function OrderFromDay() {
	return <OrderEdit bayadNew="/(main)/menu/bayad/new" />;
}
