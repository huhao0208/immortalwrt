# Input: paired AP records, IPv4 neighbors, then dynamic bridge records.
# An old neighbor may supply an IP hint, never evidence of a connection.
function valid(mac) {
 return length(mac)==17 && mac ~ /^([a-f0-9][a-f0-9]:)+[a-f0-9][a-f0-9]$/ &&
        substr(mac,2,1) ~ /[02468ace]/ && mac!="00:00:00:00:00:00"
}
function private_ip(ip,  oct,i) {
 if (split(ip,oct,"[.]")!=4) return 0
 for (i=1;i<=4;i++) if (oct[i] !~ /^(0|[1-9][0-9]*)$/ || oct[i]+0>255) return 0
 return oct[1]==10 || (oct[1]==172 && oct[2]>=16 && oct[2]<=31) || (oct[1]==192 && oct[2]==168)
}
function remember(m,type,s,role) {
 if (kind[m] && kind[m]!=type) conflict[m]=1
 if (kind[m] && network[m]!=role) ambiguousRole[m]=1
 network[m]=role
 kind[m]=type
 signal[m]=s
}
FILENAME==ARGV[1] {
 if (FNR==1 && $0=="YX1") {start=1;next}
 if (FNR==1 && $1=="YX2") {
   if (NF!=4 || length($2)>32 || length($3)>64 || length($4)>12 ||
       $2 !~ /^(-|[A-Za-z0-9][A-Za-z0-9_.-]*)$/ ||
       $3 !~ /^(-|[A-Za-z0-9][A-Za-z0-9_.-]*)$/ || $4 !~ /^(0|[1-9][0-9]*)$/) exit 1
   start=2; model=$2; rom=$3; uptime=$4
   next
 }
 if (start==2 && !done && $1=="BAND") {
   if ((NF!=2 && NF!=4) || $2 !~ /^(wifi24|wifi5|wifi6)$/ || ++interfaces>64) exit 1
   if (NF==4 && ($3 !~ /^[1-9][0-9]*$/ || $3+0>($2=="wifi24"?14:233) ||
       $4 !~ /^(20|40|80|160|320)$/)) exit 1
   if (NF==2 || (band[$2] && (channel[$2]!=$3 || width[$2]!=$4))) ambiguous[$2]=1
   channel[$2]=$3
   width[$2]=$4
   band[$2]=1
   next
 }
 if ($0=="END" && !done) {done=1;next}
 mac=tolower($1)
 if (!start || done || (NF!=3 && NF!=4) || !valid(mac) || $2 !~ /^(wifi24|wifi5|wifi6|bond|wired)$/ ||
     (NF==4 && (start!=2 || $2 !~ /^wifi/ || $4 !~ /^(main|iot)$/)) ||
     (start==2 && $2 ~ /^wifi/ && !band[$2]) ||
     ($3!="-" && ($3 !~ /^-[0-9]+$/ || $3+0 < -120 || $3+0 >= 0)) || ++count>512) exit 1
 remember(mac,$2,$3,$4)
 next
}
FILENAME==ARGV[2] {
 if (NF==2 && $2=="FAILED" && private_ip($1)) failed[$1]=1
 mac=tolower($3)
 if (!valid(mac) || $2!="lladdr" || $1 !~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ ||
     $NF !~ /^(STALE|REACHABLE|DELAY|PROBE|PERMANENT)$/) next
 if ($1==peer && mac==ap && $NF!="STALE") paired=1
 if ($NF=="REACHABLE") live[mac]=1
 known[$1]=1
 if (ip[mac] && ip[mac]!=$1) multi[mac]=1
 ip[mac]=$1
 next
}
FILENAME==ARGV[3] {
 mac=tolower($1)
 if (!valid(mac) || $2!="dev" || $4!="used" || $6!="master" || $7!="br-lan" ||
     $0 ~ / (static|permanent|self|local)( |$)/) next
 split($5,t,"/")
 if (t[2] !~ /^[0-9]+$/ || t[2]+0>=60) next
 if (port[mac] && port[mac]!=$3) conflict[mac]=1
 port[mac]=$3
}
END {
 if (!start || !done || !paired || (start==2 && !interfaces)) exit 1
 if (port[ap] ~ /^lan[1-4]$/ && !conflict[ap]) {
   uplink=port[ap]
   for (m in port) {
     if (port[m] !~ /^lan[1-4]$/ || m==ap || port[m]==port[ap]) continue
     if (ip[m] || kind[m]) remember(m,port[m],"-")
   }
 }
 # Older helpers consume a bare array. The new helper wraps both fields
 # with state and age at serving time, from a single atomic cache file.
 if (fields && start==2) {
   printf "\"node\":{\"uptimeSec\":%s,\"bands\":[",uptime
   split("wifi24 wifi5 wifi6",names," ")
   sep=""
   for (i=1;i<=3;i++) if (band[names[i]]) {
     printf "%s\"%s\"",sep,names[i]
     sep=","
   }
   printf "]"
   sep=""
   for (i=1;i<=3;i++) {
     b=names[i]
     if (!band[b] || ambiguous[b]) continue
     if (!sep) printf ",\"radios\":["
     printf "%s{\"band\":\"%s\",\"channel\":%d,\"width\":%d}",sep,b,channel[b],width[b]
     sep=","
   }
   if (sep) printf "]"
   if (private_ip(peer) && !multi[ap]) printf ",\"managementIPv4\":\"%s\",\"managementMAC\":\"%s\"",peer,ap
   if (model!="-") printf ",\"model\":\"%s\"",model
   if (rom!="-") printf ",\"version\":\"%s\"",rom
   if (uplink) printf ",\"uplink\":\"%s\"",uplink
   printf "},"
 }
 if (fields) {
   sep=""
   for (addr in failed) if (!known[addr]) {
     if (!sep) printf "\"unreachable\":["
     printf "%s\"%s\"",sep,addr
     sep=","
   }
   if (sep) printf "],"
   for (m in live) if (!kind[m] && !multi[m]) kind[m]="unknown"
 }
 if (fields) printf "\"clients\":"
 printf "["
 sep=""
 for (m in kind) {
   if (conflict[m] || m==ap) continue
   printf "%s{\"macaddr\":\"%s\",\"kind\":\"%s\"",sep,m,kind[m]
   if (ip[m] && !multi[m]) printf ",\"ipaddr\":\"%s\"",ip[m]
   if (!ambiguousRole[m] && network[m]) printf ",\"network\":\"%s\"",network[m]
   if (live[m] && !multi[m]) printf ",\"reachable\":true"
   if (kind[m] ~ /^wifi/ && signal[m]!="-") printf ",\"signal\":%d",signal[m]
   printf "}"
   sep=","
 }
 print "]"
}
