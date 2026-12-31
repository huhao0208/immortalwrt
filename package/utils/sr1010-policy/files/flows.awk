# conntrack -L is already scoped to one LAN address. Only consider accelerated
# original-direction unicast TCP/UDP, never the reply tuple or another zone.
$1 ~ /^(tcp|udp)$/ && /\[(HW_)?OFFLOAD\]/ && !/zone=/ {
    dst = sport = dport = ""
    for (i=1;i<=NF;i++) {
        if ($i ~ /^dst=/ && !dst) dst=substr($i,5)
        if ($i ~ /^sport=/ && !sport) sport=substr($i,7)
        if ($i ~ /^dport=/ && !dport) dport=substr($i,7)
    }
    if (dst ~ /^[a-fA-F0-9:.]+$/ && sport ~ /^[0-9]+$/ && dport ~ /^[0-9]+$/)
        print $1,dst,sport,dport
}
