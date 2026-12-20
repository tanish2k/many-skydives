#pragma once
#include <array>
// The tab pair shortcuts are for the operator. An agent must not switch
// the other side's page through the Mac's shared menu accelerators.
inline bool pairShortcut(unsigned key, int mods){
    return mods==5 && (key==18||key==19||key==20);
}
// Match only browser tab chords from a verified, app-local sender. Reserve
// Shift-Command-T/W as well so they can't start the two-window practice test
// or close an entire window when the sender intended to change one tab.
inline bool tabChord(unsigned key, int mods){
    if(mods==4){
        for(unsigned code:{17u,13u,18u,19u,20u,21u,23u,22u,26u,28u,25u})
            if(code==key)return true;
    }
    if(mods==12)return key==30||key==33||key==17||key==13;
    return (mods==2||mods==10)&&key==48;
}
// Pure decision logic for one verified Skydive sender. No event tap, posting,
// text handling or system settings. Input is already local to Direct Browser.
struct ShiftRoute {
    unsigned held=0;
    // Return 9 for Shift down, 10 for release, zero for normal AppKit dispatch.
    int edge(bool right, bool down, bool target, bool receiver, bool editing, bool chord) {
        const unsigned bit=right?2u:1u;
        if(!down) {
            if(!(held&bit))return 0;
            held&=~bit;
            return 10;
        }
        if(!(held&bit)&&(!target||!receiver||editing||chord))return 0;
        held|=bit;
        return 9;
    }
};

// Keyboard positions for A, J K L, Space, arrows, and registers 1 to 6.
// These positions match KeyboardEvent.code used by VĀYU. No typed text.
constexpr std::array<int,15> playCodes={0,38,40,37,49,123,124,125,126,18,19,20,21,23,22};
inline int playToken(unsigned code){
    for(unsigned i=0;i<playCodes.size();i++)if(unsigned(playCodes[i])==code)return int(i)+1;
    return 0;
}
struct PlayRoute {
    unsigned held=0;
    int edge(int token,bool down,bool enabled,bool chord,bool repeat){
        if(token<=0||unsigned(token)>playCodes.size())return 0;
        const unsigned bit=1u<<(token-1);
        if(!down){
            if(!(held&bit))return 0;
            held&=~bit;return 12;
        }
        if(!(held&bit)&&(!enabled||chord||repeat))return 0;
        held|=bit;return 11;
    }
};
