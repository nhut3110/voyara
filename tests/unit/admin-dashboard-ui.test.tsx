// @vitest-environment jsdom
import * as React from 'react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {AdminDashboard} from '@/app/admin/dashboard';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe('Admin PIN gate',()=>{
 it('submits only after six digits and never loads metrics before server verification',async()=>{
  document.cookie='voyara_csrf=fixture; path=/';
  const fetcher=vi.fn().mockImplementation((path:string)=>path.includes('/unlock')?Promise.resolve(Response.json({data:{unlocked:true}})):new Promise(()=>{}));vi.stubGlobal('fetch',fetcher);
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><AdminDashboard/></QueryClientProvider>);
  expect(fetcher).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'Mở dashboard'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('PIN quản trị 6 số'),{target:{value:'012345'}});
  fireEvent.click(screen.getByRole('button',{name:'Mở dashboard'}));
  await waitFor(()=>expect(fetcher).toHaveBeenCalledWith('/api/v1/admin/unlock',expect.objectContaining({method:'POST',body:JSON.stringify({pin:'012345'})})));
  await screen.findByRole('heading',{name:'Tổng quan hệ thống'});
  expect(screen.queryByLabelText('PIN quản trị 6 số')).not.toBeInTheDocument();
 });
});
