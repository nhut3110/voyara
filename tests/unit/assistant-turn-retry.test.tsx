// @vitest-environment jsdom
import React from 'react';
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
const mocks=vi.hoisted(()=>({api:vi.fn(),fetch:vi.fn(),key:0}));
vi.mock('@/lib/api-client',async original=>({...await original<typeof import('@/lib/api-client')>(),apiFetch:mocks.api,ensureCsrfToken:async()=> 'csrf-fixture',createClientIdempotencyKey:()=>`attempt-${++mocks.key}`}));
import {AssistantClient} from '@/app/s/[spaceId]/assistant/assistant-client';
beforeEach(()=>{vi.clearAllMocks();mocks.key=0;vi.stubGlobal('fetch',mocks.fetch);mocks.api.mockResolvedValue({messages:[],drafts:[]});});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe('Expense-safe manual retries',()=>{
 it.each([true,false])('rotates a turn key only when server proves retry safety: %s',async(safe)=>{
  mocks.fetch.mockImplementation(async()=>new Response(`data: ${JSON.stringify({type:'error',code:'AI_SAFETY_UNAVAILABLE',message:'Không thể kiểm tra an toàn.',safe_to_retry:safe})}\n\n`,{headers:{'Content-Type':'text/event-stream'}}));
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(<QueryClientProvider client={client}><AssistantClient userId="u" spaceId="s" homeCurrencyCode="VND" role="owner" initialStatus={{mode:'custom',available:true,unavailable_reason:null,source:'space_custom',consent_tokens:[],model_id:'fixture',user_has_consent:true}} initialConversations={[{id:'c',title:'fixture',created_at:'2026-12-03'}]} initialConversation={{id:'c',data:{messages:[],drafts:[]},loadedAt:Date.now()}}/></QueryClientProvider>);
  fireEvent.change(screen.getByRole('textbox',{name:'Nhập nội dung cho trợ lý chi tiêu'}),{target:{value:'100 CNY bằng bao nhiêu VND?'}});
  fireEvent.click(screen.getByRole('button',{name:'Gửi tin nhắn'}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Thử lại ngay'})).toBeEnabled());
  fireEvent.click(screen.getByRole('button',{name:'Thử lại ngay'}));
  await waitFor(()=>expect(mocks.fetch).toHaveBeenCalledTimes(2));
  const keys=mocks.fetch.mock.calls.map(([,opts])=>opts.headers['Idempotency-Key']);
  expect(keys[1]===keys[0]).toBe(!safe);client.clear();
 });
});
