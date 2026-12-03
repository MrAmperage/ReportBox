import test from 'node:test';
import assert from 'node:assert/strict';
import '@angular/compiler';
import { createEnvironmentInjector, Injector, inject } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import './support/angular-source-imports.mjs';

const { DataStoreRegistry } = await import('../src/app/services/data-store/data-store.ts');
const { AuthenticationService } = await import('../src/app/services/authentication/authentication.service.ts');
const { EventService } = await import('../src/app/services/events/event.service.ts');
const settle = () => new Promise(resolve=>setImmediate(resolve));
const url='/api/enterprises';
const id='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const changed='enterprise.updated';

function setup(t) {
    const auth = { Epoch: 1, IsAuthenticated:()=>true, SessionInvalidated$:new Subject() };
    const channels=new Map();
    const events={Ready$:new Subject(),ResyncRequired$:new Subject(),Subscribe(name){if(!channels.has(name)) channels.set(name,new Subject());return channels.get(name);}};
    const injector = createEnvironmentInjector([
        ...provideHttpClientTesting(),
        {provide:HttpClient,useFactory:()=>new HttpClient(inject(HttpBackend))},
        {provide:AuthenticationService,useValue:auth},
        {provide:EventService,useValue:events},
        {provide:DataStoreRegistry,useFactory:()=>new DataStoreRegistry()},
    ],Injector.NULL);
    const controller=injector.get(HttpTestingController), registry=injector.get(DataStoreRegistry);
    t.after(()=>{if(!injector.destroyed) injector.destroy();controller.verify({ignoreCancelled:true});});
    return {auth,events,registry,controller,injector};
}

test('Angular registry shares a live HTTP store and serializes SSE point reads after a snapshot',async t=>{
    const {registry,controller,events}=setup(t);
    const source={url,events:[changed],entityReads:true};
    const first=registry.acquire(source), second=registry.acquire(source);
    assert.strictEqual(first.store,second.store);
    await settle();
    const pending=controller.expectOne(url);
    assert.equal(pending.request.method,'GET');
    events.Subscribe(changed).next({id});
    events.Subscribe(changed).next({id});
    controller.expectNone(`${url}/${id}`);
    pending.flush([{id,name:'before'}]);
    await settle();
    controller.expectOne(`${url}/${id}`).flush({id,name:'after'});
    await settle();
    assert.deepEqual(first.store.rows(),[{id,name:'after'}]);
    first.release();
    assert.equal(second.store.ready(),true);
    second.release();
    assert.deepEqual(first.store.rows(),[]);
    events.Subscribe(changed).next({id});
    events.Ready$.next();
    await settle();
    controller.expectNone(url);
    controller.expectNone(`${url}/${id}`);
});

test('Angular registry scopes events, handles a deleted row and reloads on reconnect',async t=>{
    const {registry,controller,events}=setup(t);
    const lease=registry.acquire({url,events:[changed],entityReads:true,enterpriseId:id});
    await settle();controller.expectOne(url).flush([{id,name:'row'}]);await settle();
    events.Subscribe(changed).next({id,enterpriseId:other});
    await settle();controller.expectNone(`${url}/${id}`);
    events.Subscribe(changed).next({id,enterpriseId:id});
    await settle();controller.expectOne(`${url}/${id}`).flush(null,{status:404,statusText:'Not Found'});await settle();
    assert.deepEqual(lease.store.rows(),[]);
    events.Ready$.next();
    await settle();controller.expectOne(url).flush([{id:other,name:'snapshot'}]);await settle();
    assert.deepEqual(lease.store.rows(),[{id:other,name:'snapshot'}]);
    lease.release();
});

test('Angular injector destruction and session invalidation cancel HTTP and dispose leases',async t=>{
    const {registry,controller,auth,events,injector}=setup(t);
    const lease=registry.acquire({url,events:[changed],entityReads:true});
    await settle();const request=controller.expectOne(url);
    auth.Epoch++;auth.SessionInvalidated$.next();
    assert.equal(request.cancelled,true);
    assert.deepEqual(lease.store.rows(),[]);
    assert.equal(registry.acquire({url,events:[changed]}),null);
    injector.destroy();
    events.Ready$.next();await settle();controller.expectNone(url);
});

test('Angular registry clears forbidden snapshots and retry restores only a fresh result',async t=>{
    const {registry,controller,events}=setup(t);
    const lease=registry.acquire({url,events:[changed]});
    await settle();controller.expectOne(url).flush([{id}]);await settle();
    events.Ready$.next();
    await settle();controller.expectOne(url).flush({},{status:403,statusText:'Forbidden'});await settle();
    assert.deepEqual(lease.store.rows(),[]);
    assert.equal(lease.store.unavailable(),true);
    assert.equal(lease.store.ready(),false);
    assert.ok(lease.store.error());
    lease.store.retry();await settle();controller.expectOne(url).flush([{id:other}]);await settle();
    assert.deepEqual(lease.store.rows(),[{id:other}]);assert.equal(lease.store.ready(),true);
    assert.equal(lease.store.unavailable(),false);lease.release();
});


test('sorted dictionary point reads move rows and preserve ID tie-break', async t => {
    const { registry, controller, events } = setup(t);
    const lease = registry.acquire({url, events:[changed], entityReads:true, order:'name'});
    await settle();
    controller.expectOne(url).flush([{id:other,name:'Я'},{id,name:'А'}]);
    await settle();
    assert.deepEqual(lease.store.rows().map(row=>row.id),[id,other]);
    events.Subscribe(changed).next({id});
    await settle();
    controller.expectOne(`${url}/${id}`).flush({id,name:'Яя'});
    await settle();
    assert.deepEqual(lease.store.rows().map(row=>row.id),[other,id]);
    events.Subscribe(changed).next({id});
    await settle();
    controller.expectOne(`${url}/${id}`).flush({id,name:'Я'});
    await settle();
    assert.deepEqual(lease.store.rows().map(row=>row.id),[id,other]);
    lease.release();
});
