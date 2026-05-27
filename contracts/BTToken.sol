// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract BTToken is ERC20, Ownable {
    address public authorizedMinter;

    event AuthorizedMinterSet(address indexed minter);

    constructor() ERC20("Birex Token", "BT") Ownable(msg.sender) {}

    function setAuthorizedMinter(address minter) external onlyOwner {
        authorizedMinter = minter;
        emit AuthorizedMinterSet(minter);
    }

    function mint(address to, uint256 amount) external {
        require(msg.sender == authorizedMinter || msg.sender == owner(), "not authorized");
        _mint(to, amount);
    }

    function burn(uint256 amount) external {
        _burn(msg.sender, amount);
    }
}

