#include "../native/ShiftRoute.hpp"
#include <cassert>
#include <initializer_list>
#include <cstdio>
int main(){
  for(unsigned code=0;code<128;code++)for(int flags=0;flags<16;flags++){
    assert(pairShortcut(code,flags)==(flags==5&&(code==18||code==19||code==20)));
  }
  for(int code:{17,13,18,19,20,21,23,22,26,28,25}){
    assert(tabChord(code,4));
    for(int flags:{0,1,2,8,5,6,9})assert(!tabChord(code,flags));
  }
  assert(tabChord(48,2)&&tabChord(48,10)&&!tabChord(48,0)&&!tabChord(48,8));
  assert(tabChord(33,12)&&tabChord(30,12)&&!tabChord(0,4)&&!tabChord(9,4));
  assert(tabChord(13,12)&&tabChord(17,12));
  ShiftRoute a,b;
  for(bool sender:{true,false})for(bool receiver:{true,false})
    for(bool editing:{true,false})for(bool chord:{true,false}) {
      bool eligible=sender&&receiver&&!editing&&!chord;
      assert(a.edge(false,true,sender,receiver,editing,chord)==(eligible?9:0));
      assert(a.edge(false,false,false,false,true,true)==(eligible?10:0));
      assert(!a.held);
    }
  assert(a.edge(false,true,true,true,false,false)==9);
  assert(b.edge(false,true,true,true,false,false)==9);
  assert(a.edge(true,true,true,true,false,false)==9);
  assert(a.held==3&&b.held==1);
  assert(a.edge(false,false,true,true,false,false)==10);
  assert(a.held==2&&b.held==1);
  assert(!a.edge(false,false,true,true,false,false));
  assert(b.edge(false,false,false,false,true,true)==10);
  assert(a.edge(true,false,false,false,true,true)==10);
  assert(!a.held&&!b.held);
  PlayRoute first,second;
  for(int n=1;n<=15;n++){
     assert(playToken(playCodes[n-1])==n);
     assert(!first.edge(n,true,false,false,false));
     assert(!first.edge(n,true,true,true,false));
     assert(!first.edge(n,true,true,false,true));
     assert(first.edge(n,true,true,false,false)==11);
     assert(second.edge(n,true,true,false,false)==11);
     assert(second.edge(n,false,false,true,false)==12);
     assert(!second.edge(n,false,true,false,false));
     assert(first.held&&!second.held);
     assert(first.edge(n,false,false,false,false)==12);
  }
  for(int other:{1,2,3,4,5,33,50,53,56,60,122,200})assert(!playToken(other));
  assert(!first.edge(16,true,true,false,false));
  puts("PASS app-local eligibility, two senders, Shift sides, protected releases");
}
