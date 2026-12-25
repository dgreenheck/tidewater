// CPU regression tests. No server, network, storage or GPU required.
import assert from 'node:assert/strict';
import test from 'node:test';
import { RelayRoom, NEUTRAL } from '@controller-plus/sdk/relay-host';
import { Input } from '../src/core/Input.js';
import { PhoneInput, context, phoneView, onPhoneInput } from '../src/core/PhoneInput.js';
import { PerspectiveCamera, Vector3 } from '../src/engine/index.js';
import { Player } from '../src/player/Player.js';
import { BoatController } from '../src/player/BoatController.js';
import { BoatModel } from '../src/world/BoatModel.js';
import { HOUSE } from '../src/world/boat/Wheelhouse.js';
import { Colliders } from '../src/world/Colliders.js';
import { Game } from '../src/game/Game.js';
import { FishingRod } from '../src/game/FishingRod.js';

function setup() {

	globalThis.window = new EventTarget();
	globalThis.document = new EventTarget();
	const input = new Input( new EventTarget() );
	const pad = input.phone = new PhoneInput();
	const app = { input, player: { mode: 'walk' } };
	// Exercise Game.update with the real rod transitions but no rendering.
	const rod = Object.assign( Object.create( FishingRod.prototype ), {
		state: 'stowed', fishPos: new Vector3(), bobber: new Vector3(), dip: 0, lineOut: 10, update() {},
	} );
	const game = app.game = Object.assign( Object.create( Game.prototype ), {
		app, rod, vendors: [], display: {}, state: { stats: {} }, updateBoat() {}, toast() {},
	} );
	const ui = {};
	const send = ( buttons = [], axes = [ 0, 0, 0, 0 ] ) => pad.receive( {
		axes, buttons: Array.from( { length: 16 }, ( _, i ) => Number( buttons.includes( i ) ) ),
	}, context( app, ui ) );
	const frame = () => {

		pad.frame( app, ui, context( app, ui ), 1 / 60 );
		app.player.update?.( 1 / 60 );
		game.update( 1 / 60 );
		input.endFrame();

	};
	const tap = ( i ) => { send( [ i ] ); send(); frame(); };
	return { app, input, pad, rod, game, ui, send, frame, tap };

}

test( 'movement, look, board, helm combinations, drop, leave and jump overboard', () => {

	const { app, input, pad, send, tap, frame } = setup();
	const terrain = { heightAt: () => 1 }, colliders = new Colliders();
	const camera = new PerspectiveCamera( 62, 1, 0.1, 1000 );
	const query = { allocate: () => 0, setPoint() {} };
	const model = new BoatModel();
	const boat = new BoatController( { model, terrain, colliders, query } );
	const p = app.player = new Player( { camera, input, terrain, colliders, query, boat } );
	const start = p.position.clone(), yaw = p.yaw;
	send( [ 3 ], [ 0, - 1, 0.45, 0 ] );
	for ( let i = 0; i < 20; i ++ ) frame();
	assert.ok( p.position.distanceTo( start ) > 0.5 );
	assert.notEqual( p.yaw, yaw );
	boat.toWorld( model.boardPoint, p.position );
	tap( 1 );
	assert.equal( p.mode, 'deck' );
	p.deckPos.set( HOUSE.helmX, model.lines.deckY, HOUSE.seatZ );
	tap( 1 );
	assert.equal( p.mode, 'boat' );
	send( [], [ 0, - 0.5, 0, 0 ] );
	frame();
	assert.equal( boat.throttleTarget, 0.35 );
	send( [ 0, 2 ], [ 0.6, - 1, 0.4, 0 ] );
	frame();
	assert.equal( boat.throttleTarget, 1 );
	assert.ok( boat.steer < 0 && p.helmYaw < 0 );
	pad.reset();
	frame();
	assert.equal( boat.throttleTarget, 0 );
	assert.equal( p.camMode, 'first' );
	assert.equal( camera.fov, 62 );
	tap( 1 );
	assert.equal( p.mode, 'deck' );
	p.deckPos.copy( model.exitPoints[ 0 ] );
	tap( 1 );
	assert.ok( [ 'swim', 'walk' ].includes( p.mode ) );

} );

test( 'a lost hold cannot cast, but a real release and a short tap can', () => {

	const { pad, input, rod, tap, send, frame } = setup();
	tap( 2 );
	send( [ 0 ] );
	frame();
	assert.equal( rod.state, 'windup' );
	pad.reset();
	input.phone = null;
	frame();
	assert.equal( rod.state, 'idle' );
	input.phone = pad;
	send();
	frame();
	assert.equal( rod.state, 'idle' );
	send( [ 0 ] );
	frame();
	send();
	frame();
	assert.equal( rod.state, 'flick' );
	// A graceful tab close may send button-up just before the socket closes.
	pad.reset();
	frame();
	assert.equal( rod.state, 'idle' );
	tap( 0 );
	assert.equal( rod.state, 'flick' );

} );

test( 'phone loss preserves local keys, pointer lock and a local windup', () => {

	const { input, pad, rod, tap, frame } = setup();
	tap( 2 );
	input.locked = true;
	input.keys.add( 'KeyW' );
	input.mouseDown = true;
	frame();
	pad.reset();
	input.phone = null;
	frame();
	assert.ok( input.down( 'KeyW' ) && input.locked );
	assert.equal( rod.state, 'windup' );
	input.mouseDown = false;
	frame();
	assert.equal( rod.state, 'flick' );

} );

test( 'strike, reel, release on loss, retrieve and put away', () => {

	const { game, rod, pad, send, tap, frame } = setup();
	tap( 2 );
	rod.setState( 'floating' );
	game.bite = { phase: 'take', t: 2, species: 'silverside', kg: 0.05 };
	tap( 0 );
	assert.equal( rod.state, 'fighting' );
	const d = game.fight.distance;
	send( [ 0 ] );
	frame();
	assert.ok( game.fight.distance < d );
	const reeled = game.fight.distance;
	pad.reset();
	frame();
	assert.ok( game.fight.distance >= reeled );
	game.fight = null;
	rod.setState( 'floating' );
	tap( 2 );
	assert.equal( rod.state, 'retrieving' );
	tap( 1 );
	assert.equal( rod.state, 'stowed' );

} );

test( 'held buttons do not change meaning, guide owns navigation and all layouts identify P1', () => {

	const { game, input, send, frame } = setup();
	send( [ 2 ] );
	frame();
	send( [ 2 ] );
	assert.ok( ! input.hit( 'Space' ) );
	send();
	let steps = 0;
	game.guide = { open: true, next: () => steps ++, update() {} };
	send( [ 0 ], [ 1, - 1, 1, 1 ] );
	frame();
	assert.equal( steps, 1 );
	assert.equal( game.rod.state, 'idle' );
	assert.equal( input.down( 'KeyW' ), false );
	assert.deepEqual( input.consumeLook(), { x: 0, y: 0 } );
	for ( const mode of 'ready guide walk swim deck boat fly cast line fight catch panel help'.split( ' ' ) ) {

		const v = phoneView( mode );
		assert.equal( v.playerLabel, 'P1 Phone' );
		assert.equal( v.playerColor, '#5fe3d4' );
		assert.ok( v.instruments.lcd.every( ( s ) => s.length <= 20 ) );
		assert.ok( Object.values( v.faceLabels || {} ).every( ( s ) => /^[A-Z0-9][A-Z0-9 -]{0,7}$/.test( s ) ) );

	}

} );

test( 'relay resets and late packets cannot release an armed cast', () => {

	const { pad, tap, frame, rod } = setup();
	const room = new RelayRoom( { room: 'ROOM01', endpoint: 'ws://127.0.0.1/ws' }, class {}, {
		peer: false, localControllers: false,
	} );
	const off = onPhoneInput( room, ( id, input ) => {

		if ( id === 'p1' ) input ? pad.receive( input, 'cast' ) : pad.reset();

	} );
	const send = ( seq, held, playerId = 'p1' ) => {

		const input = NEUTRAL();
		input.buttons[ 0 ] = Number( held );
		room.session.emit( 'device-input', { playerId, wire: 1, seq, input } );
		frame();

	};
	try {

		room.session.emit( 'state', { room: { players: [ { id: 'p1', name: 'Finn', connected: true } ] } } );
		tap( 2 );
		send( 10, true );
		assert.equal( rod.state, 'windup' );
		send( 11, false, 'other' );
		send( 9, false );
		assert.equal( rod.state, 'windup' );
		send( undefined, false );
		assert.equal( rod.state, 'idle' );
		// Wire 1 relayed packet for p1, input kind 1, no optional axes.
		const binary = ( seq, mask ) => {

			const bytes = new Uint8Array( [ 4, 2, 112, 49, 1, seq, 0, 0, mask, 0 ] );
			room.session.emit( 'binary', { path: 'socket', bytes } );
			frame();

		};
		binary( 11, 1 );
		assert.equal( rod.state, 'windup' );
		binary( 12, 0 );
		assert.equal( rod.state, 'flick' );

	} finally {

		off();
		room.close();

	}

} );
