// Face buttons in SDK order (south, east, west, north). Keep the two sticks in
// place across play contexts, including the release-to-cast transition.
const rigs = {
	ready: [ 'Explore' ],
	walk: [ 'Jump', 'Interact', 'Rod', 'Sprint' ],
	deck: [ 'Jump', 'Interact', 'Rod', 'Sprint' ],
	swim: [ 'Up', 'Interact', 'Dive', 'Sprint' ],
	boat: [ 'Boost', 'Leave', 'Camera', 'Light' ],
	fly: [ 'Up', 'Exit', 'Down', 'Fast' ],
	cast: [ 'Cast', 'Put away', 'Jump', 'Sprint' ],
	line: [ 'Strike', 'Put away', 'Retrieve', 'Jump' ],
	fight: [ 'Reel', 'Jump' ],
	catch: [ 'Continue' ],
	guide: [ 'Next', 'Skip' ],
	panel: [ 'Choose', 'Close', 'Previous', 'Next' ],
	help: [ 'Resume', 'Toggle time' ],
};

const codes = {
	Jump: 'Space', Up: 'Space', Dive: 'KeyC', Down: 'KeyC', Exit: 'KeyF',
	Interact: 'KeyE', Leave: 'KeyE', Rod: 'KeyR', 'Put away': 'KeyR',
	Sprint: 'ShiftLeft', Fast: 'ShiftLeft', Boost: 'ShiftLeft', Camera: 'KeyV', Light: 'KeyL',
	Continue: 'Escape',
};

export function context( app, ui ) {

	const { game, player } = app;
	if ( ui.helpOpen ) return 'help';
	if ( game.guide?.open ) return 'guide';
	if ( game.hud?.standOpen || game.hud?.invOpen ) return 'panel';
	if ( game.landing ) return 'catch';
	if ( app.freeCam ) return 'fly';
	if ( game.fight ) return 'fight';
	if ( game.rod.equipped ) return game.rod.lineInWater || game.rod.state === 'flick' ? 'line' : 'cast';
	return player.mode;

}

export function phoneView( mode ) {

	const labels = rigs[ mode ];
	const lcd = [ 'TIDEWATER  P1 PHONE', mode.toUpperCase(), 'SELECT BAG  START ?' ];
	if ( mode === 'line' ) lcd[ 2 ] = 'STRIKE ON THE BITE';
	if ( mode === 'fight' ) lcd[ 2 ] = 'EASE OFF IN RED';
	if ( mode === 'cast' ) lcd[ 2 ] = 'HOLD THEN RELEASE';
	if ( mode === 'boat' ) lcd[ 2 ] = 'STEER + THROTTLE';
	const view = {
		kind: 'gamepad', title: 'Tidewater', playerLabel: 'P1 Phone', playerColor: '#5fe3d4',
		modes: [ 'gamepad' ], instruments: { lcd },
	};
	const faces = [ 'face.south', 'face.east', 'face.west', 'face.north' ];
	if ( [ 'ready', 'help', 'guide', 'catch', 'panel' ].includes( mode ) ) {

		lcd[ 2 ] = mode === 'panel' ? 'FOCUS THEN CHOOSE' : 'TAP TO CONTINUE';
		return { ...view, layout: 'compact', buttons: labels.map( ( label, i ) => ( { id: faces[ i ], label } ) ) };

	}

	return {
		...view, completeControls: true,
		parts: { left: 'stick', right: mode === 'fight' ? 'buttons-2-over-stick' : 'stick-buttons', shoulders: 'none' },
		faceLabels: Object.fromEntries( faces.map( ( id, i ) => [ id, ( labels[ i ] || 'X' ).toUpperCase() ] ) ),
		captions: { 'stick.left': mode === 'boat' ? 'Helm' : 'Move', 'stick.right': 'Look' },
	};

}

// RelayRoom emits neutral input on stale state as well as a real release.
// In SDK 0.40 the sequenced relay-input and its accepted input share the
// buttons array (motion normalisation can replace the outer object). Never
// turn an SDK reset or stale recovery into a press or release.
export function onPhoneInput( room, receive ) {

	const sent = new WeakSet();
	const offFrame = room.on( 'relay-input', ( { seq, input } ) => {

		if ( Number.isInteger( seq ) ) sent.add( input.buttons );

	} );
	const offInput = room.on( 'input', ( { playerId, input, recovered } ) => {

		receive( playerId, sent.delete( input.buttons ) && ! recovered ? input : null );

	} );
	return () => { offFrame(); offInput(); };

}

export class PhoneInput {

	constructor() {

		this.keys = new Set();
		this.pressed = new Set();
		this.held = [];
		this.reset();

	}

	reset() {

		this.keys.clear();
		this.pressed.clear();
		this.held.length = 0;
		this.axes = [];
		this.helm = null;
		this.cast = null;

	}

	receive( input, mode ) {

		const { axes, buttons } = input;
		this.axes = axes;
		const down = ( i ) => buttons[ i ] > 0.5;
		const actions = rigs[ mode ];
		for ( const i of [ 0, 1, 2, 3, 8, 9 ] ) {

			if ( ! down( i ) ) {

				if ( this.held[ i ] === 'Cast' && this.cast ) this.cast.released = true;
				this.keys.delete( this.held[ i ] );
				this.held[ i ] = null;

			} else if ( ! this.held[ i ] ) {

				// Never reinterpret a held button as a new press after a view change.
				const action = i === 8 ? 'KeyI' : i === 9 ? 'Help' : actions[ i ];
				const code = codes[ action ] || action || 'Unused';
				if ( code === 'Cast' ) this.cast = { released: false };
				this.held[ i ] = code;
				this.keys.add( code );
				this.pressed.add( code );

			}

		}

		const x = axes[ 0 ] + Number( down( 15 ) ) - Number( down( 14 ) );
		const y = axes[ 1 ] + Number( down( 13 ) ) - Number( down( 12 ) );
		// Walking uses Tidewater's normalised WASD direction. The helm accepts
		// continuous values, so preserve fine steering and low-speed approaches.
		const clamp = ( v ) => Math.max( - 1, Math.min( 1, v ) );
		this.helm = mode === 'boat' ? { forward: clamp( - y ), steer: clamp( - x ) } : null;
		for ( const [ key, value ] of [ [ 'KeyW', - y ], [ 'KeyS', y ], [ 'KeyA', - x ], [ 'KeyD', x ] ] ) {

			if ( ! this.helm && value > 0.28 ) this.keys.add( key );
			else this.keys.delete( key );

		}

	}

	frame( app, ui, mode, dt ) {

		const hit = ( key ) => this.pressed.has( key );
		const { game, input } = app;
		if ( mode !== 'boat' ) this.helm = null;
		if ( mode === 'guide' ) {

			if ( hit( 'Skip' ) ) game.guide.close();
			else if ( hit( 'Next' ) ) game.guide.next();

		} else if ( mode === 'panel' ) {

			const hud = game.hud;
			const panel = hud.invOpen ? hud.inv : hud.stand;
			const buttons = [ ...panel.querySelectorAll( 'button:enabled' ) ];
			const index = buttons.indexOf( document.activeElement );
			if ( hit( 'Close' ) ) {

				if ( hud.invOpen ) hud.toggleInventory( false );
				else hud.closeStand();

			} else if ( hit( 'Choose' ) && index >= 0 ) buttons[ index ].click();
			else if ( hit( 'Previous' ) || hit( 'Next' ) || hit( 'Choose' ) ) {

				const step = hit( 'Previous' ) ? - 1 : 1;
				buttons[ index < 0 ? 0 : ( index + step + buttons.length ) % buttons.length ]?.focus( { focusVisible: true } );

			}

		} else if ( mode === 'help' || hit( 'Help' ) ) {

			if ( hit( 'Toggle time' ) ) app.toggleTime();
			if ( hit( 'Resume' ) || hit( 'Help' ) ) ui.toggleHelp( mode !== 'help' );

		} else {

			const rate = 900 * Math.min( dt, 0.05 );
			input.look.x += ( this.axes[ 2 ] || 0 ) * rate;
			input.look.y += ( this.axes[ 3 ] || 0 ) * rate;
			return;

		}

		this.keys.clear();
		this.pressed.clear();
		this.axes = [];
		this.helm = null;
		this.cast = null;

	}

	endFrame() {

		this.pressed.clear();

	}

}
